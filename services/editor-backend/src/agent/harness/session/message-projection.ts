import { agentToolCallSchema } from '@w3d/contracts/schemas';
import type {
  AgentMessagePart,
  AgentMessageUsage,
  AgentToolCall,
  MessageLogRow,
  ProviderContentPart,
  ProviderMessage,
} from './message-log.types';

/**
 * 把消息日志行投影为 provider 消息。
 *
 * 这是「绝不重建」不变量的唯一实现点，因此遵守三条硬规则：
 * 1. `toolCalls` 直接搬运，`function.arguments` 是字符串，**不重新序列化**；
 * 2. 所有字段一律保留，不做裁剪、改名或补默认值；
 * 3. 图像无法渲染时**抛错**，不允许静默丢弃 —— 静默丢图是最难排查的
 *    一类故障（模型看不到图但一切看起来正常）。
 *
 * 注：`toolCalls` 列是 MySQL `json` 类型，存储时会重排对象键序（语义等价）；
 * 数组顺序、键集合与所有字符串值均逐字保留。
 */
export function projectToProviderMessages(
  rows: MessageLogRow[],
): ProviderMessage[] {
  return rows.map((row) => projectRow(row));
}

export function projectRow(row: MessageLogRow): ProviderMessage {
  const message: ProviderMessage = {
    role: row.role,
    content: projectContent(row),
  };

  if (row.role === 'assistant' && row.toolCalls?.length) {
    message.tool_calls = row.toolCalls;
  }
  if (row.role === 'assistant' && row.reasoningContent != null) {
    message.reasoning_content = row.reasoningContent;
  }
  if (row.role === 'tool' && row.toolCallId != null) {
    message.tool_call_id = row.toolCallId;
  }

  return message;
}

function projectContent(row: MessageLogRow): string | ProviderContentPart[] | null {
  if (!row.parts?.length) {
    return row.content ?? null;
  }

  const parts: ProviderContentPart[] = row.parts.map((part) => {
    if (part.type === 'text') {
      return { type: 'text', text: part.text };
    }
    return { type: 'image_url', image_url: buildImageUrl(part) };
  });

  // 纯文本分段的场景退化为字符串，避免给 provider 发无意义的分段数组。
  if (parts.every((part) => part.type === 'text')) {
    return parts.map((part) => (part as { text: string }).text).join('');
  }
  return parts;
}

function buildImageUrl(
  part: Extract<AgentMessagePart, { type: 'image' }>,
): { url: string; detail?: string } {
  const url = part.url || part.dataUrl;
  if (!url) {
    // fileId 只对 Responses API 有效；当前走 Chat Completions，
    // 宁可抛错也不能把图悄悄丢掉。
    throw new Error(
      part.fileId
        ? `图像分段只有 fileId（${part.fileId}），Chat Completions 无法引用；请改用 url 或 dataUrl，或迁移到 Responses API`
        : '图像分段缺少 url / dataUrl，已拒绝静默丢弃',
    );
  }
  return part.detail ? { url, detail: part.detail } : { url };
}

/**
 * 归一化 provider 的 token 用量。
 *
 * **三种形状都要认**，否则成本与缓存命中率会被统计成 0：
 * - OpenAI：`prompt_tokens` / `completion_tokens` / `prompt_tokens_details.cached_tokens`
 * - DeepSeek：`prompt_cache_hit_tokens`
 * - Anthropic：`input_tokens` / `output_tokens` / `cache_read_input_tokens`
 *
 * Anthropic 的 `total_tokens` 要自己算：它的响应里没有这个字段，
 * 而成本核算按总量记账，缺了会让总量恒为 0。
 */
export function normalizeUsage(
  raw: Record<string, unknown> | null | undefined,
): AgentMessageUsage | null {
  if (!raw) return null;

  const usage: AgentMessageUsage = { raw };
  const inputTokens = raw.prompt_tokens ?? raw.input_tokens;
  const outputTokens = raw.completion_tokens ?? raw.output_tokens;
  assignNumber(usage, 'promptTokens', inputTokens);
  assignNumber(usage, 'completionTokens', outputTokens);
  assignNumber(
    usage,
    'totalTokens',
    raw.total_tokens ??
      (typeof inputTokens === 'number' && typeof outputTokens === 'number'
        ? inputTokens + outputTokens
        : undefined),
  );

  const details = raw.prompt_tokens_details as
    | Record<string, unknown>
    | undefined;
  // 三个字段都表示"缓存命中、按缓存价计费"的输入 token；
  // `cache_creation_input_tokens` 刻意不算进来 —— 那是**写入**缓存的部分
  const cached =
    raw.prompt_cache_hit_tokens ??
    details?.cached_tokens ??
    raw.cache_read_input_tokens ??
    undefined;
  assignNumber(usage, 'cachedTokens', cached);

  const completionDetails = raw.completion_tokens_details as
    | Record<string, unknown>
    | undefined;
  assignNumber(
    usage,
    'reasoningTokens',
    completionDetails?.reasoning_tokens ?? raw.reasoning_tokens,
  );

  return usage;
}

function assignNumber(
  target: AgentMessageUsage,
  key: 'promptTokens' | 'completionTokens' | 'totalTokens' | 'cachedTokens' | 'reasoningTokens',
  value: unknown,
): void {
  if (typeof value === 'number' && Number.isFinite(value)) {
    target[key] = value;
  }
}

/**
 * 供服务层复用：从原始 tool_calls 载荷做结构性校验后原样搬运。
 *
 * 校验规则来自共享契约 `@w3d/contracts/schemas`，与前端使用同一份定义，
 * 避免两侧对 `arguments` 必须是字符串这类关键约束各行其是。
 */
export function normalizeToolCalls(value: unknown): AgentToolCall[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.map((item) => {
    const parsed = agentToolCallSchema.safeParse(item);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(issue?.message || 'tool_call 结构非法，拒绝入库');
    }
    return parsed.data;
  });
}
