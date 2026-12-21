import type { AgentMessagePart } from '@w3d/contracts/schemas';

/**
 * 帧生命周期管理。
 *
 * 视觉回路里最贵的一项：截图会随每一轮被重复发送，成本复合增长。
 * 三个实测得出的结论决定了这里的设计：
 *
 * 1. **状态没变就不该重拍**。连续 GUI 帧共享 60-80% 的视觉 token，
 *    重复发送是纯浪费。因此以 `stateHash`（场景状态指纹）去重。
 * 2. **一张图只该服务一次模型调用**，之后降级为文字摘要
 *    （ACON 模式，报告省 26-54% token 且精度≥95%）。
 * 3. **宽高比会影响计费**。GPT 按 bounding-grid 计费，细长宽高比最多贵 84%，
 *    而大屏编辑器天然是宽屏 —— 这里对长宽比做硬约束。
 */

export type FrameDetail = 'low' | 'high' | 'original' | 'auto';

export interface FrameRequest {
  target: '2d' | '3d';
  stateHash: string;
  /** 请求的细节档；`low` 会降采样，是控制成本的主要旋钮。 */
  detail: FrameDetail;
  /** 视口像素尺寸，用于长宽比校验。 */
  width: number;
  height: number;
  /** 渲染结果的引用方式：三选一。 */
  url?: string;
  dataUrl?: string;
  fileId?: string;
  mimeType?: string;
}

export interface FrameRef {
  id: string;
  target: '2d' | '3d';
  stateHash: string;
  detail: FrameDetail;
  width: number;
  height: number;
  mimeType: string;
  url?: string;
  dataUrl?: string;
  fileId?: string;
  /** 帧被采集时的轮次，用于保留窗口判定。 */
  round: number;
  /**
   * **本次获取**是否复用了既有帧（未重新渲染）。
   *
   * 注意语义：这是"这一次 acquire 的行为"，不是"这个帧的属性"。
   * 因此复用时返回的是副本而非存储对象本身 —— 存储对象保持稳定，
   * 调用方拿到的是本次获取快照。
   */
  reused: boolean;
}

export interface FrameManagerOptions {
  /** 超过该长宽比（或 1/该值）拒绝，避免宽条带来的额外计费。 */
  maxAspectRatio?: number;
  /** 图像在历史里保留原图的最大轮数，更早的降级为文字摘要。 */
  fullFrameRetentionRounds?: number;
  /** 同一 target 允许存在的帧上限。 */
  maxFramesPerTarget?: number;
}

export const DEFAULT_FRAME_OPTIONS: Required<FrameManagerOptions> = Object.freeze({
  // 1.6 覆盖常见的 16:10 视口；再宽就要求客户端改尺寸
  maxAspectRatio: 1.6,
  fullFrameRetentionRounds: 2,
  maxFramesPerTarget: 4,
});

export class FrameManager {
  private readonly options: Required<FrameManagerOptions>;
  private readonly frames = new Map<string, FrameRef>();
  private sequence = 0;
  private round = 0;

  constructor(options: FrameManagerOptions = {}) {
    this.options = { ...DEFAULT_FRAME_OPTIONS, ...options };
  }

  beginRound(): number {
    this.round += 1;
    return this.round;
  }

  get currentRound(): number {
    return this.round;
  }

  /**
   * 采集或复用一帧。
   *
   * 若该 target 已存在**相同 stateHash 且同档位**的帧，直接复用而不重新渲染 ——
   * 这是省 token 最直接的一招。档位不同则视为不同帧（`low` 与 `high` 的
   * 用途不同，不能互相顶替）。
   */
  acquire(request: FrameRequest): FrameRef {
    assertAspectRatio(request, this.options.maxAspectRatio);
    assertReference(request);
    this.sequence += 1;

    const reused = this.findReusable(request);
    if (reused) {
      // 复用时仍推进轮次，否则保留窗口会把还在用的帧降级掉。
      reused.round = this.round;
      // 返回副本并标记"本次为复用"：reused 描述的是 acquire 的行为，
      // 不是帧的属性（早期版本只更新 round 没更新 reused，导致调用方
      // 永远看到 reused=false，无法判断是否真的省下了一次渲染）。
      return { ...reused, reused: true };
    }

    const frame: FrameRef = {
      id: `frame-${this.sequence}`,
      target: request.target,
      stateHash: request.stateHash,
      detail: request.detail,
      width: request.width,
      height: request.height,
      mimeType: request.mimeType ?? 'image/png',
      url: request.url,
      dataUrl: request.dataUrl,
      fileId: request.fileId,
      round: this.round,
      reused: false,
    };
    this.frames.set(frame.id, frame);
    this.evict(request.target);
    return frame;
  }

  private findReusable(request: FrameRequest): FrameRef | null {
    for (const frame of this.frames.values()) {
      if (frame.target !== request.target) continue;
      if (frame.stateHash !== request.stateHash) continue;
      if (frame.detail !== request.detail) continue;
      return frame;
    }
    return null;
  }

  /** 同一 target 的帧数超限时，淘汰最旧的。 */
  private evict(target: '2d' | '3d'): void {
    const targetFrames = [...this.frames.values()]
      .filter((frame) => frame.target === target)
      .sort((left, right) => left.round - right.round || left.id.localeCompare(right.id));

    while (targetFrames.length > this.options.maxFramesPerTarget) {
      const oldest = targetFrames.shift();
      if (!oldest) break;
      this.frames.delete(oldest.id);
    }
  }

  /**
   * 历史里的帧是否还保留原图。
   * 超出保留窗口的帧降级为文字摘要，图不再进上下文。
   */
  keepsFullImage(frame: FrameRef): boolean {
    return this.round - frame.round <= this.options.fullFrameRetentionRounds;
  }

  /**
   * 把帧渲染成文字摘要，用于历史降级。
   *
   * 摘要必须带 `stateHash` 与轮次：模型需要知道自己"曾经看过什么状态"，
   * 否则会反复重拍同一画面。
   */
  toTextSummary(frame: FrameRef): string {
    const shape = describeAspectRatio(frame.width, frame.height);
    return `[第 ${frame.round} 轮已查看 ${frame.target} 视口画面：${frame.width}×${frame.height}（${shape}），状态指纹 ${frame.stateHash.slice(0, 8)}]`;
  }

  /** 转成消息内容分段；超出保留窗口时返回 null，由调用方改用摘要。 */
  toContentPart(frame: FrameRef): Extract<AgentMessagePart, { type: 'image' }> | null {
    if (!this.keepsFullImage(frame)) return null;
    return {
      type: 'image',
      mimeType: frame.mimeType,
      url: frame.url,
      dataUrl: frame.dataUrl,
      fileId: frame.fileId,
      detail: frame.detail,
    };
  }

  /** 当前仍持有可能进入上下文的原图数量（含复用）。 */
  activeFrameCount(): number {
    return this.frames.size;
  }
}

/**
 * 长宽比硬约束。
 *
 * 拒绝而不是自动裁剪：裁剪会改变画面内容，让模型看到与实际不符的视口；
 * 而"截图太宽"是客户端应当修正的问题，应该早失败、明确指出。
 */
function assertAspectRatio(
  request: FrameRequest,
  maxAspectRatio: number,
): void {
  if (!Number.isFinite(request.width) || !Number.isFinite(request.height)) {
    throw new Error('视口尺寸必须是有限数字');
  }
  if (request.width <= 0 || request.height <= 0) {
    throw new Error(`视口尺寸非法：${request.width}×${request.height}`);
  }
  const ratio = Math.max(request.width / request.height, request.height / request.width);
  if (ratio > maxAspectRatio) {
    throw new Error(
      `视口长宽比 ${ratio.toFixed(2)} 超过上限 ${maxAspectRatio}（当前 ${request.width}×${request.height}）。` +
        '过宽的图像在某些 provider 上按 bounding-grid 计费，最多贵 84%，请改为接近正方形的尺寸。',
    );
  }
}

/** 图像必须给出一种可下发的引用方式，否则拒绝 —— 绝不静默丢图。 */
function assertReference(request: FrameRequest): void {
  if (!request.url && !request.dataUrl && !request.fileId) {
    throw new Error('帧缺少 url / dataUrl / fileId，拒绝静默丢弃图像');
  }
}

function describeAspectRatio(width: number, height: number): string {
  const ratio = width / height;
  if (ratio > 1.2) return '横向';
  if (ratio < 0.83) return '纵向';
  return '接近正方形';
}
