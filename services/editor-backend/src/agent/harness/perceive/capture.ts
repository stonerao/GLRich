import { createHash } from 'node:crypto';
import type { PublicSomMark } from './marks';

/**
 * `capture_viewport` 协议。
 *
 * 这是 2D / 3D 统一的**观测入口**，也是多模态回路唯一的"眼睛"。
 * 设计由四条实测约束决定：
 *
 * 1. **图管空间，文本管事实。** 图像用于空间关系、遮挡、布局与风格判断；
 *    数值事实必须走结构化 `state`。因为该档位模型 OCR 相对最弱
 *    （视觉评测里 #14 / 91.9%），而数字孪生画面里到处都是文字与数值 ——
 *    让它从画面里"读"数字是可靠性最低的做法。
 * 2. **`asOf` 必返。** 数字孪生的实时数据可能滞后，模型绝不能拿两小时前的
 *    缓存值说"当前温度 25 度"。这是正确性要求，不是优化项。
 * 3. **长宽比与引用方式由 M4 的 FrameManager 把关**，本层只负责协议形状。
 * 4. **标记只下发公开字段**（编号/名称/类型），绝不含 entityId 与坐标。
 */

export type CaptureTarget = '2d' | '3d';
export type CaptureDetail = 'low' | 'high' | 'original' | 'auto';

export interface CaptureRequest {
  target: CaptureTarget;
  /** 是否需要叠加编号标记。指代型任务必须为 true。 */
  marks: boolean;
  /** 细节档：`low` 降采样，是控制成本的主要旋钮。 */
  detail: CaptureDetail;
  /** 指定相机（3D 专用）；缺省用当前视角。 */
  camera?: string;
}

export interface CaptureImage {
  dataUrl?: string;
  url?: string;
  fileId?: string;
  mimeType: string;
  width: number;
  height: number;
  detail: CaptureDetail;
}

export interface CaptureResult {
  image: CaptureImage;
  /** 下发给模型的标记（仅公开字段）。 */
  marks: PublicSomMark[];
  /** 结构化状态：事实的唯一来源。 */
  state: Record<string, unknown>;
  /** 数据观测时间（ISO 8601）。**必返**，用于判断事实的新鲜度。 */
  asOf: string;
  /** 场景状态指纹，用于帧去重（M4）与验证器比较。 */
  stateHash: string;
}

export interface CaptureValidation {
  ok: boolean;
  problems: string[];
}

/**
 * 校验捕获结果。
 *
 * 刻意**不做宽容处理**：缺 `asOf` 或图无引用都必须失败。
 * 前者会让模型把陈旧数据当现状，后者会被下游静默丢图 ——
 * 两者都是"不报错的错误"，只能在这里拦住。
 */
export function validateCaptureResult(result: Partial<CaptureResult>): CaptureValidation {
  const problems: string[] = [];

  const image = result.image;
  if (!image) {
    problems.push('缺少 image');
  } else {
    if (!image.dataUrl && !image.url && !image.fileId) {
      problems.push('图像缺少 url / dataUrl / fileId，拒绝静默丢弃');
    }
    if (!image.mimeType) problems.push('图像缺少 mimeType');
    if (!Number.isFinite(image.width) || image.width <= 0) problems.push('图像宽度非法');
    if (!Number.isFinite(image.height) || image.height <= 0) problems.push('图像高度非法');
  }

  if (!result.asOf) {
    problems.push('缺少 asOf：数字孪生数据可能滞后，必须声明观测时间');
  } else if (Number.isNaN(Date.parse(result.asOf))) {
    problems.push(`asOf 不是合法的 ISO 时间：${result.asOf}`);
  }

  if (!result.state || typeof result.state !== 'object') {
    problems.push('缺少结构化 state：数值事实只能来自 state，不能从画面读');
  }

  if (!result.stateHash) {
    problems.push('缺少 stateHash：帧去重与验证器比较都依赖它');
  }

  if (!Array.isArray(result.marks)) {
    problems.push('缺少 marks 数组（无标记时也应为空数组）');
  } else {
    for (const mark of result.marks) {
      // 边界检查：公开标记不允许夹带内部字段
      const extra = Object.keys(mark).filter(
        (key) => !['mark', 'label', 'kind'].includes(key),
      );
      if (extra.length) {
        problems.push(`标记 ${mark.mark} 夹带内部字段：${extra.join('、')}`);
      }
    }
  }

  return { ok: problems.length === 0, problems };
}

/**
 * 计算场景状态指纹。
 *
 * 用途有三：帧去重（状态没变不重拍）、验证器比较（同一目标两次观测是否变化）、
 * 诊断（同一 stateHash 却视觉不同 → 渲染有问题而非数据有问题）。
 *
 * 实现上对**键名排序后再哈希**，因此对象键序不影响结果 ——
 * 否则每次序列化顺序不同就会让指纹漂移，去重直接失效。
 */
export function computeStateHash(state: Record<string, unknown>): string {
  return createHash('sha256').update(stableStringify(state), 'utf8').digest('hex');
}

/** 递归按键名排序的稳定序列化。 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(',')}}`;
}

/**
 * 事实新鲜度评估。
 *
 * 返回是否"足够新"以及人类可读的描述。策略是**把判断显式化**：
 * 与其让模型自己猜"这个数据算不算旧"，不如由消费方给出阈值，
 * 并把结论连同 `asOf` 一起交给模型。
 */
export function assessFreshness(
  asOf: string,
  now: Date,
  maxAgeMs: number,
): { fresh: boolean; ageMs: number | null; describe: string } {
  const observed = Date.parse(asOf);
  if (Number.isNaN(observed)) {
    return { fresh: false, ageMs: null, describe: `观测时间无法解析：${asOf}` };
  }

  const ageMs = Math.max(0, now.getTime() - observed);
  if (ageMs <= maxAgeMs) {
    return { fresh: true, ageMs, describe: `数据为 ${formatAge(ageMs)}前观测` };
  }
  return {
    fresh: false,
    ageMs,
    describe: `数据已滞后 ${formatAge(ageMs)}（超过 ${formatAge(maxAgeMs)} 阈值），引用时须说明这是历史值`,
  };
}

function formatAge(ms: number): string {
  if (ms < 1000) return `${ms} 毫秒`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时`;
  return `${Math.round(hours / 24)} 天`;
}
