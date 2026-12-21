import type { MessageLogRow } from '../session/message-log.types';

/**
 * 历史压缩。
 *
 * 长期对话必须压缩，否则上下文无界增长；但压缩方式会直接影响正确性：
 *
 * - **近 N 轮保留原文**：模型需要精确的前文才能连贯；
 * - **更早的轮次降级为摘要**：只留角色与首句，丢掉图像与工具细节；
 * - **工具调用必须成对保留或成对丢弃**：只留 assistant 的 tool_call 而丢掉
 *   对应的 tool 结果，回放给 provider 会直接 400（配对是硬约束）。
 *
 * 最后一条是这里最容易出错的地方：朴素的"按轮截断"会把配对拆散。
 * 因此截断点必须**对齐到轮次边界**，而一轮的边界由工具调用与结果的完整性决定。
 */

export interface CompactionOptions {
  /** 保留原文的最近轮数。 */
  keepRecentRounds?: number;
  /** 单条历史消息的摘要长度上限。 */
  summaryMaxChars?: number;
}

export const DEFAULT_COMPACTION_OPTIONS: Required<CompactionOptions> = Object.freeze({
  keepRecentRounds: 3,
  summaryMaxChars: 120,
});

export interface CompactionResult {
  /** 压缩后的历史，顺序与输入一致。 */
  rows: MessageLogRow[];
  /** 被降级为摘要的条数。 */
  summarized: number;
  /** 被丢弃的条数（超出上限的极旧内容）。 */
  dropped: number;
  /** 是否发生了轮次边界对齐（配对保护被触发）。 */
  protectedPairs: number;
}

/**
 * 压缩历史。
 *
 * @param rows 按时间升序的消息日志行
 */
export function compactHistory(
  rows: MessageLogRow[],
  options: CompactionOptions = {},
): CompactionResult {
  const settings = { ...DEFAULT_COMPACTION_OPTIONS, ...options };
  if (rows.length === 0) {
    return { rows: [], summarized: 0, dropped: 0, protectedPairs: 0 };
  }

  const boundaries = findRoundBoundaries(rows);
  const keepFrom = boundaries.length > settings.keepRecentRounds
    ? boundaries[boundaries.length - settings.keepRecentRounds]
    : 0;

  const result: MessageLogRow[] = [];
  let summarized = 0;
  let protectedPairs = 0;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];

    // 工具结果永远紧跟其 assistant 调用，且两者要么都在保留区，要么都进摘要区。
    // 因为 keepFrom 落在轮次边界上，这里只需按 index 比较即可。
    if (index >= keepFrom) {
      result.push(row);
      continue;
    }

    // 保护配对：若该轮被压缩，成对的 tool 消息也要保留其"存在性"，
    // 否则只剩 assistant 的 tool_call 会让下游 400。
    if (row.role === 'tool') {
      protectedPairs += 1;
    }
    result.push(summarizeRow(row, settings.summaryMaxChars));
    summarized += 1;
  }

  return {
    rows: result,
    summarized,
    dropped: 0,
    protectedPairs,
  };
}

/**
 * 找出每轮的起始下标。
 *
 * 一轮的起点是「非 tool、非紧跟工具调用的 assistant 之后的第一条 user 消息」。
 * 简化实现：以 `user` 消息作为轮次起点 —— 这也是本 Harness 的约定
 * （用户消息开启一轮），并顺带保证工具配对不会被切开。
 */
export function findRoundBoundaries(rows: MessageLogRow[]): number[] {
  const boundaries: number[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index].role === 'user') boundaries.push(index);
  }
  return boundaries.length ? boundaries : [0];
}

/**
 * 把一条消息降级为摘要。
 *
 * 刻意**保留 role 与工具配对字段**：压缩的是内容，不是结构。
 * 结构一旦被破坏，回放就会失败。
 */
function summarizeRow(row: MessageLogRow, maxChars: number): MessageLogRow {
  return {
    role: row.role,
    content: summarizeText(row.content, maxChars),
    // 图像在压缩区不再下发（原图只保留近几轮）
    parts: null,
    // 工具配对信息保留，避免回放 400
    toolCalls: row.toolCalls ? row.toolCalls.map((call) => ({ ...call, function: { ...call.function } })) : null,
    toolCallId: row.toolCallId,
    reasoningContent: summarizeText(row.reasoningContent, maxChars),
  };
}

function summarizeText(text: string | null, maxChars: number): string | null {
  if (!text) return text ?? null;
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxChars) return compact;
  return `${compact.slice(0, maxChars)}…（已压缩）`;
}

/**
 * 校验压缩后的历史仍可安全回放。
 *
 * 这是压缩的**验收条件**：每个 assistant 的 tool_call 必须都能找到配对的
 * tool 结果，否则回放给 provider 会 400。压缩前先跑一次，避免把坏上下文
 * 送进循环。
 */
export function assertToolPairing(rows: MessageLogRow[]): {
  ok: boolean;
  orphans: string[];
} {
  const requested = new Set<string>();
  const answered = new Set<string>();

  for (const row of rows) {
    if (row.role === 'assistant' && row.toolCalls) {
      for (const call of row.toolCalls) requested.add(call.id);
    }
    if (row.role === 'tool' && row.toolCallId) {
      answered.add(row.toolCallId);
    }
  }

  const orphans = [
    ...[...requested].filter((id) => !answered.has(id)),
    ...[...answered].filter((id) => !requested.has(id)),
  ].sort((left, right) => left.localeCompare(right));

  return { ok: orphans.length === 0, orphans };
}
