import type { AgentToolCall } from '@w3d/contracts/schemas';
import type { ProviderMessage } from '../../session/message-log.types';
import type { ModelTurn } from '../../loop/termination';
import type {
  ProtocolAdapter,
  ProtocolCallContext,
  ProtocolHttpRequest,
  ProtocolRequest,
  ProtocolResponse,
} from './types';
import { parseToolArguments, stringifyToolArguments } from './types';

/**
 * Anthropic Messages API 的适配器。
 *
 * ## 状态：**未经真实端点验证**
 *
 * 编写时手头没有可用的 Anthropic key，因此本文件的正确性由**协议级单测**
 * （请求构造 / 响应解析 / stop_reason 映射 / 工具块合并 / 图像往返）保证，
 * 而不是端到端跑通。首次接入真实 key 时必须按
 * `scripts/agent-harness-verify/verify.mjs` 的流程做一次真机自检。
 *
 * ## 与 OpenAI 的四类差异（都已在此处理）
 *
 * 1. **端点与鉴权**：`/v1/messages`，`x-api-key` + `anthropic-version`（不是 Bearer）
 * 2. **消息结构**：`system` 提到顶层；`max_tokens` **必填**；工具定义用 `input_schema`
 * 3. **工具形状**：`tool_use.input` 是**对象**，而本项目的消息契约要求
 *    `arguments` 是**字符串** → 在这里双向转换，**绝不让对象漏进消息日志**；
 *    `role:'tool'` 要变成 user 消息里的 `tool_result` 块，且**连续结果必须合并进
 *    同一条 user 消息**（Anthropic 不接受两条连续的同角色消息）
 * 4. **结束原因**：`stop_reason` → 本项目的中立 `finish_reason`
 *
 * ## 明确不支持：思考块（thinking）
 *
 * Anthropic 的思考模式要求把带 `signature` 的 `thinking` 块**原样回传**，
 * 而本项目的消息表目前只存文本、存不下 signature。硬做会把 thinking 块破坏成
 * 无效回放（比不支持更糟），因此这里**丢弃**思考块并在解析时标注，等消息模型
 * 扩展后再补。
 */

export const ANTHROPIC_API_VERSION = '2023-06-01';
export const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096;
export const ANTHROPIC_DEFAULT_TEMPERATURE = 0.2;

/** Anthropic 只接受这几种图像媒体类型。 */
const ANTHROPIC_IMAGE_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

/** 拼接 `/v1/messages`，容忍 base 已含 `/v1` 或完整路径。 */
export function resolveAnthropicMessagesUrl(baseUrl: string): string {
  const trimmed = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('模型条目缺少 Base URL');
  if (/\/messages$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/messages`;
  return `${trimmed}/v1/messages`;
}

type AnthropicContentBlock = Record<string, unknown>;

/**
 * `stop_reason` → 中立 `finish_reason`。
 *
 * 缺失时返回空串而**不是 `'stop'`**：空串会被终止判定视为"无法识别"并转人工，
 * 而猜成 `'stop'` 会把一个异常结束伪装成正常完成（这条是本项目的硬约定）。
 */
export function mapAnthropicStopReason(value: unknown): string {
  const reason = typeof value === 'string' ? value : '';
  switch (reason) {
    case 'tool_use':
      return 'tool_calls';
    case 'end_turn':
    case 'stop_sequence':
      return 'stop';
    case 'max_tokens':
      return 'length';
    case 'refusal':
      return 'content_filter';
    default:
      return reason;
  }
}

/** `data:image/png;base64,xxx` → Anthropic 的 base64 source。 */
function toAnthropicImageBlock(url: string): AnthropicContentBlock {
  const text = String(url ?? '').trim();
  const dataUrlMatch = /^data:([^;,]+);base64,(.*)$/is.exec(text);
  if (dataUrlMatch) {
    const mediaType = dataUrlMatch[1].toLowerCase();
    if (!ANTHROPIC_IMAGE_MEDIA_TYPES.has(mediaType)) {
      // 不支持的媒体类型直接拒绝：发出去只会得到一个 400，且错误信息不如这里明确
      throw new Error(
        `Anthropic 不支持该图像格式（${mediaType}），请改用 JPEG / PNG / GIF / WebP`,
      );
    }
    return {
      type: 'image',
      source: { type: 'base64', media_type: mediaType, data: dataUrlMatch[2] },
    };
  }

  return { type: 'image', source: { type: 'url', url: text } };
}

function toAnthropicContentBlocks(
  content: ProviderMessage['content'],
): AnthropicContentBlock[] {
  if (typeof content === 'string') {
    return content ? [{ type: 'text', text: content }] : [];
  }
  if (!Array.isArray(content)) return [];

  const blocks: AnthropicContentBlock[] = [];
  for (const part of content) {
    if (part?.type === 'text') {
      if (part.text) blocks.push({ type: 'text', text: part.text });
      continue;
    }
    if (part?.type === 'image_url') {
      blocks.push(toAnthropicImageBlock(part.image_url?.url ?? ''));
    }
  }
  return blocks;
}

/**
 * 把中立消息列表转成 Anthropic 的 `messages` + 顶层 `system`。
 *
 * 三处必须的变形：
 * - `system` 消息**抽出来**放顶层（Anthropic 没有 system 角色）；
 * - `role:'tool'` → user 消息里的 `tool_result` 块，**连续多个合并成一条**；
 * - assistant 的 `tool_calls` → `tool_use` 块，`arguments` 字符串解析回对象。
 */
export function toAnthropicMessages(messages: readonly ProviderMessage[]): {
  system?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: AnthropicContentBlock[] }>;
} {
  const systemParts: string[] = [];
  const output: Array<{
    role: 'user' | 'assistant';
    content: AnthropicContentBlock[];
  }> = [];

  for (const message of messages) {
    if (message.role === 'system') {
      const text =
        typeof message.content === 'string'
          ? message.content
          : toAnthropicContentBlocks(message.content)
              .map((block) => String(block.text ?? ''))
              .join('\n');
      if (text) systemParts.push(text);
      continue;
    }

    if (message.role === 'tool') {
      const block: AnthropicContentBlock = {
        type: 'tool_result',
        tool_use_id: message.tool_call_id ?? '',
        content:
          typeof message.content === 'string'
            ? message.content
            : JSON.stringify(message.content ?? ''),
      };
      // 合并：上一条也是 tool_result 时追加进同一条 user 消息。
      // Anthropic 要求角色交替，连续两条 user 消息会直接 400。
      const last = output[output.length - 1];
      const lastIsToolResultGroup =
        last?.role === 'user' &&
        last.content.length > 0 &&
        last.content.every((item) => item.type === 'tool_result');
      if (lastIsToolResultGroup) {
        last.content.push(block);
      } else {
        output.push({ role: 'user', content: [block] });
      }
      continue;
    }

    if (message.role === 'assistant') {
      // 桌面会话保留原始内容块，尤其是带签名的 thinking 和 tool_use。
      if (Array.isArray(message.content) && message.content.some(block =>
        ['tool_use', 'thinking', 'redacted_thinking'].includes(block.type))) {
        output.push({ role: 'assistant', content: message.content as AnthropicContentBlock[] });
        continue;
      }
      const blocks: AnthropicContentBlock[] = [];
      const text =
        typeof message.content === 'string'
          ? message.content
          : toAnthropicContentBlocks(message.content)
              .map((block) => String(block.text ?? ''))
              .join('');
      if (text) blocks.push({ type: 'text', text });

      for (const call of message.tool_calls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: call.id,
          name: call.function?.name ?? '',
          input: parseToolArguments(call.function?.arguments ?? ''),
        });
      }

      // 空内容的消息不推入：Anthropic 拒绝空 content 数组，
      // 也拒绝空的 text 块，推入只会换来一个 400
      if (blocks.length) output.push({ role: 'assistant', content: blocks });
      continue;
    }

    const blocks = toAnthropicContentBlocks(message.content);
    if (blocks.length) output.push({ role: 'user', content: blocks });
  }

  return {
    system: systemParts.length ? systemParts.join('\n\n') : undefined,
    messages: output,
  };
}

function toAnthropicTools(tools: ProtocolRequest['tools']): unknown[] | undefined {
  if (!tools?.length) return undefined;
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
  }));
}

function toAnthropicToolChoice(
  choice: ProtocolRequest['toolChoice'],
): Record<string, unknown> | undefined {
  if (choice === 'required') return { type: 'any' };
  if (choice === 'none') return { type: 'none' };
  if (choice === 'auto') return { type: 'auto' };
  return undefined;
}

export const anthropicAdapter: ProtocolAdapter = {
  protocol: 'anthropic',

  buildHttpRequest(
    request: ProtocolRequest,
    context: ProtocolCallContext,
  ): ProtocolHttpRequest {
    const { system, messages } = toAnthropicMessages(request.messages);

    const body: Record<string, unknown> = {
      model: request.model,
      messages,
      // 必填字段：漏掉会被端点直接拒绝，因此这里给一个明确默认值而不是省略
      max_tokens: request.maxTokens ?? ANTHROPIC_DEFAULT_MAX_TOKENS,
      temperature: request.temperature ?? ANTHROPIC_DEFAULT_TEMPERATURE,
    };
    if (system) body.system = system;

    const tools = toAnthropicTools(request.tools);
    if (tools) {
      body.tools = tools;
      const toolChoice = toAnthropicToolChoice(request.toolChoice);
      if (toolChoice) body.tool_choice = toolChoice;
    }

    return {
      url: resolveAnthropicMessagesUrl(context.baseUrl),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': context.apiKey,
        'anthropic-version': ANTHROPIC_API_VERSION,
      },
      body,
    };
  },

  parseResponse(json: unknown): ProtocolResponse {
    const root = json as {
      type?: unknown;
      content?: unknown;
      stop_reason?: unknown;
      usage?: Record<string, unknown>;
      error?: { message?: unknown; type?: unknown };
    };

    if (root?.error || root?.type === 'error') {
      const message =
        typeof root.error?.message === 'string'
          ? root.error.message
          : 'Anthropic 返回错误';
      throw Object.assign(new Error(message), {
        code: typeof root.error?.type === 'string' ? root.error.type : undefined,
      });
    }

    const blocks = Array.isArray(root?.content) ? root.content : [];
    let text = '';
    let thinking: string | null = null;
    const toolCalls: AgentToolCall[] = [];

    for (const raw of blocks) {
      const block = raw as {
        type?: unknown;
        text?: unknown;
        thinking?: unknown;
        id?: unknown;
        name?: unknown;
        input?: unknown;
      };
      if (block?.type === 'text') {
        if (typeof block.text === 'string') text += block.text;
        continue;
      }
      if (block?.type === 'thinking') {
        // 只用于观测：本轮丢弃（见文件头说明），不要假装能回放
        if (typeof block.thinking === 'string') thinking = block.thinking;
        continue;
      }
      if (block?.type === 'tool_use') {
        toolCalls.push({
          id: typeof block.id === 'string' ? block.id : `call-${toolCalls.length + 1}`,
          type: 'function',
          function: {
            name: typeof block.name === 'string' ? block.name : '',
            // input 是对象 → 本项目的契约要求字符串。转换只发生在这里。
            arguments: stringifyToolArguments(block.input),
          },
        });
      }
    }

    const turn: ModelTurn = {
      finishReason: mapAnthropicStopReason(root?.stop_reason),
      content: text ? text : null,
      reasoningContent: thinking,
      toolCalls: toolCalls.length ? toolCalls : undefined,
      usage: root?.usage ?? null,
    };

    return { turn, usage: normalizeAnthropicUsage(root?.usage ?? null) };
  },

  extractErrorText(json: unknown, status: number): string {
    const root = json as { error?: { message?: unknown; type?: unknown } };
    const message = root?.error?.message;
    if (typeof message === 'string' && message) {
      const type = typeof root?.error?.type === 'string' ? ` (${root.error.type})` : '';
      return `${message}${type}`;
    }
    if (status === 502 || status === 503 || status === 504) {
      return 'Service temporarily unavailable';
    }
    if (status === 529) return 'overloaded';
    return `provider 返回 HTTP ${status}`;
  },

  detectModalities(messages) {
    let hasImages = false;
    for (const message of messages) {
      if (!Array.isArray(message.content)) continue;
      for (const part of message.content) {
        // 注意：中立的图像分段叫 `image_url`（见 ProviderContentPart），
        // 这里检测的正是中立形状 —— 换成 Anthropic 的 `image` 会永远为 false，
        // 而失效方向恰好是"以为带了图其实没带"
        if (part?.type === 'image_url') hasImages = true;
      }
    }
    return { hasImages, hasVideo: false };
  },
};

/** Anthropic 的 usage 形状 → 中立形状。 */
function normalizeAnthropicUsage(
  raw: Record<string, unknown> | null,
): ProtocolResponse['usage'] {
  if (!raw) return null;

  const inputTokens = typeof raw.input_tokens === 'number' ? raw.input_tokens : undefined;
  const outputTokens =
    typeof raw.output_tokens === 'number' ? raw.output_tokens : undefined;
  const cachedTokens =
    typeof raw.cache_read_input_tokens === 'number'
      ? raw.cache_read_input_tokens
      : undefined;

  return {
    promptTokens: inputTokens,
    completionTokens: outputTokens,
    totalTokens:
      inputTokens !== undefined && outputTokens !== undefined
        ? inputTokens + outputTokens
        : undefined,
    cachedTokens,
    raw,
  };
}
