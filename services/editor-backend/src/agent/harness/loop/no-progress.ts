import type { AgentToolCall } from '@w3d/contracts/schemas';

/**
 * 无进展检测（模糊重复调用）。
 *
 * ## 为什么要"模糊"而不是精确相等
 *
 * 精确相等抓不住真正的死循环：模型把坐标从 `100` 挪到 `102`、把措辞改一个字，
 * 在它看来是"新尝试"，实际上是在原地打转。等它自己意识到没有进展时，
 * 预算已经烧完了。
 *
 * 因此判据是**量化后的等价**：
 * - 数值按容差量化（坐标差 5px 以内视为同一位置）；
 * - 文本折叠空白与大小写，并允许少量编辑距离（错别字/同义改写）；
 * - 工具名与参数键集合必须一致。
 *
 * 命中后由循环把上一轮的错误细节作为 `retryHint` 回传 —— 单纯拒绝重试
 * 会让模型重复同样的失败，带上错误细节它才有机会自我纠正。
 */

export interface CallSignature {
  toolName: string;
  /** 量化后的参数指纹（用于精确相等快路径）。 */
  signature: string;
  /** 原始参数字符串，用于结构化 / 编辑距离比较。 */
  rawArguments: string;
}

export interface NoProgressOptions {
  /** 数值量化容差：差在此范围内的数值视为相同。 */
  numericTolerance?: number;
  /** 字符串允许的最大编辑距离。 */
  maxEditDistance?: number;
}

export const DEFAULT_NO_PROGRESS_OPTIONS: Required<NoProgressOptions> = Object.freeze({
  numericTolerance: 5,
  maxEditDistance: 2,
});

/** 把一组工具调用折叠成可比较的指纹。 */
export function signToolCalls(
  toolCalls: AgentToolCall[],
  options: NoProgressOptions = {},
): CallSignature[] {
  const settings = { ...DEFAULT_NO_PROGRESS_OPTIONS, ...options };
  return toolCalls
    .map((call) => ({
      toolName: call.function.name,
      signature: `${call.function.name}:${quantizeArguments(call.function.arguments, settings.numericTolerance)}`,
      rawArguments: normalizeWhitespace(call.function.arguments),
    }))
    .sort((left, right) => left.signature.localeCompare(right.signature));
}

/**
 * 判断连续两次调用是否"等价"。
 *
 * @returns 等价则为 true（应早停），否则 false。
 */
export function isNoProgress(
  previous: CallSignature[],
  next: CallSignature[],
  options: NoProgressOptions = {},
): { stuck: boolean; reason: string } {
  const settings = { ...DEFAULT_NO_PROGRESS_OPTIONS, ...options };

  if (previous.length === 0 || next.length === 0) {
    return { stuck: false, reason: '缺少可比对的调用记录' };
  }
  if (previous.length !== next.length) {
    return { stuck: false, reason: '调用数量不同，视为有变化' };
  }

  for (let index = 0; index < previous.length; index += 1) {
    const left = previous[index];
    const right = next[index];

    if (left.toolName !== right.toolName) {
      return { stuck: false, reason: `工具不同：${left.toolName} vs ${right.toolName}` };
    }
    if (left.signature === right.signature) continue;
    if (argumentsEquivalent(left.rawArguments, right.rawArguments, settings)) continue;

    return {
      stuck: false,
      reason: `${left.toolName} 的参数变化超出容差`,
    };
  }

  return {
    stuck: true,
    reason: `连续两次调用了等价的工具与参数（数值容差 ${settings.numericTolerance}），判定为无进展`,
  };
}

/**
 * 参数是否等价。
 *
 * **必须结构化比较，不能只比字符串。** 早期实现把 Levenshtein 作用在
 * 字符串化的 JSON 上，结果坐标从 `100` 改到 `140` 只差 2 个字符，
 * 被判成"原地打转" —— 而那其实是真实进展（这个 bug 是被测试抓出来的）。
 *
 * 规则：数值比容差、字符串比编辑距离、结构比键集合；
 * 无法解析为 JSON 时才退回整串编辑距离。
 */
function argumentsEquivalent(
  left: string,
  right: string,
  settings: Required<NoProgressOptions>,
): boolean {
  const parsedLeft = tryParse(left);
  const parsedRight = tryParse(right);

  if (parsedLeft.ok && parsedRight.ok) {
    return valuesEquivalent(parsedLeft.value, parsedRight.value, settings);
  }
  return levenshtein(left, right) <= settings.maxEditDistance;
}

function valuesEquivalent(
  left: unknown,
  right: unknown,
  settings: Required<NoProgressOptions>,
): boolean {
  if (typeof left === 'number' && typeof right === 'number') {
    if (!Number.isFinite(left) || !Number.isFinite(right)) return left === right;
    // 数值差异超出容差即视为进展
    return Math.abs(left - right) <= settings.numericTolerance;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return levenshtein(left, right) <= settings.maxEditDistance;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length) return false;
    return left.every((item, index) => valuesEquivalent(item, right[index], settings));
  }
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftKeys = Object.keys(left as Record<string, unknown>).sort();
    const rightKeys = Object.keys(right as Record<string, unknown>).sort();
    if (leftKeys.length !== rightKeys.length) return false;
    if (leftKeys.some((key, index) => key !== rightKeys[index])) return false;
    return leftKeys.every((key) =>
      valuesEquivalent(
        (left as Record<string, unknown>)[key],
        (right as Record<string, unknown>)[key],
        settings,
      ),
    );
  }
  return left === right;
}

function tryParse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** 折叠空白与大小写，让纯格式差异不产生"新尝试"的假象。 */
function normalizeWhitespace(text: string): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * 量化参数里的数值。
 *
 * 递归处理 JSON；数值按容差取整到网格。无法解析为 JSON 时退化为原文本，
 * 不猜测结构。
 */
export function quantizeArguments(text: string, tolerance: number): string {
  const source = normalizeWhitespace(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return source;
  }
  return stableStringify(quantize(parsed, tolerance));
}

function quantize(value: unknown, tolerance: number): unknown {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (tolerance <= 0) return value;
    return Math.round(value / tolerance) * tolerance;
  }
  if (Array.isArray(value)) return value.map((item) => quantize(item, tolerance));
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, quantize(item, tolerance)] as const);
    return Object.fromEntries(entries);
  }
  return value;
}

/** 按键名排序的稳定序列化（与 capture 层同一约定）。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
  return `{${entries.join(',')}}`;
}

/**
 * 标准编辑距离。
 *
 * 刻意不用归一化形式：这里要的是"改了两个字以内"这种绝对判据，
 * 归一化会让短字符串过于宽松。
 */
export function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;

  const rows = left.length + 1;
  const cols = right.length + 1;
  let previous = Array.from({ length: cols }, (_, index) => index);
  let current = new Array<number>(cols);

  for (let row = 1; row < rows; row += 1) {
    current[0] = row;
    for (let col = 1; col < cols; col += 1) {
      const substitution = previous[col - 1] + (left[row - 1] === right[col - 1] ? 0 : 1);
      current[col] = Math.min(previous[col] + 1, current[col - 1] + 1, substitution);
    }
    [previous, current] = [current, previous];
  }
  return previous[cols - 1];
}
