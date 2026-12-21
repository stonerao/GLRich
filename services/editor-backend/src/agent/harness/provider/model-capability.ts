/**
 * 模型能力（支持的模态）判定。
 *
 * ## 为什么这件事必须做
 *
 * 实测结论：某些 provider 对**不支持的模态会静默降级** —— 把图像发给非视觉模型时，
 * 图像被替换成占位文本且**不报错**。模型于是基于一个"看不见的图"继续推理，
 * 而整条链路没有任何异常信号。
 *
 * 声明 + 发送前校验把这个失败模式从"静默错误"变成"显式拒绝"：
 * 宁可在调用前明确告诉用户"当前模型未声明支持图像，请改用多模态模型"，
 * 也不要让它拿着一团空气给出一个看起来合理的答案。
 *
 * ## 与 provider 的关系
 *
 * 本模块只做**能力判定**，不关心具体是哪家 provider。它刻意是纯函数，
 * 因为这里的判断直接影响"要不要发请求"，必须可单测且无副作用。
 */

export const MODEL_MODALITIES = ['text', 'image', 'video'] as const;

export type ModelModality = (typeof MODEL_MODALITIES)[number];

/** 一次调用实际需要哪些模态。 */
export interface ModalityRequirement {
  /** 是否携带图像（视口截图 / 附件图片）。 */
  hasImages?: boolean;
  /** 是否携带视频。 */
  hasVideo?: boolean;
}

export interface ModalityCheck {
  ok: boolean;
  /** 缺少的模态（已排序，便于断言与展示）。 */
  missing: ModelModality[];
  /** 可直接展示给用户的说明。 */
  message: string;
}

/**
 * 推导一次调用需要的模态集合。
 *
 * 文本永远是必需的 —— 即便是纯图像请求也需要模型回文本。
 */
export function requiredModalities(requirement: ModalityRequirement = {}): ModelModality[] {
  const required: ModelModality[] = ['text'];
  if (requirement.hasImages) required.push('image');
  if (requirement.hasVideo) required.push('video');
  return required.sort();
}

/** 归一化声明值：只保留已知项、去重、排序；为空时退回 `['text']`。 */
export function normalizeModalities(declared: unknown): ModelModality[] {
  const source = Array.isArray(declared) ? declared : [];
  const valid = new Set<string>(MODEL_MODALITIES);
  const normalized = [
    ...new Set(
      source
        .map((item) => String(item ?? '').trim().toLowerCase())
        .filter((item) => valid.has(item)),
    ),
  ].sort() as ModelModality[];

  // 空集合退回 ['text']：让"什么都干不了"的模型变成"至少能干文本"，
  // 否则一个空数组会让所有调用都失败，比误判更难排查。
  return normalized.length ? normalized : ['text'];
}

/**
 * 校验声明是否覆盖所需模态。
 *
 * **不抛错**，返回结构化结果 —— 调用方需要把 `message` 直接展示给用户，
 * 并可能降级（例如去掉图像只发文本）而不是整单失败。
 */
export function checkModalities(
  declared: unknown,
  requirement: ModalityRequirement = {},
): ModalityCheck {
  const available = new Set(normalizeModalities(declared));
  const required = requiredModalities(requirement);
  const missing = required.filter((modality) => !available.has(modality));

  if (missing.length === 0) {
    return { ok: true, missing: [], message: '模型能力满足本次调用' };
  }

  return {
    ok: false,
    missing,
    message: `当前模型未声明支持${missing.map(describeModality).join('、')}。请改用支持该类型（多模态）的模型，或在「AI 模型」中确认其支持的模型类型。`,
  };
}

export function describeModality(modality: ModelModality): string {
  switch (modality) {
    case 'text':
      return '文本';
    case 'image':
      return '图像';
    case 'video':
      return '视频';
    default:
      return String(modality);
  }
}

/** 模态的界面标签，供前端复用同一份文案。 */
export const MODALITY_LABELS: Record<ModelModality, string> = Object.freeze({
  text: '文本',
  image: '图片',
  video: '视频',
});
