import { openAIAdapter } from './openai-adapter';
import { anthropicAdapter } from './anthropic-adapter';
import { normalizeProtocol, type ProtocolAdapter } from './types';

/**
 * 按**协议**取适配器。
 *
 * 未知协议一律按 OpenAI 兼容处理（`normalizeProtocol` 的语义）：
 * 这条路上"宽容"比"严格"安全 —— 多数自建端点都是 OpenAI 兼容的，
 * 而在这里抛错会让用户连"填了个没见过的协议名"都无法自诊。
 */
export function adapterFor(protocol: unknown): ProtocolAdapter {
  return normalizeProtocol(protocol) === 'anthropic' ? anthropicAdapter : openAIAdapter;
}

export { openAIAdapter, anthropicAdapter };
export * from './types';
export {
  resolveAnthropicMessagesUrl,
  mapAnthropicStopReason,
  toAnthropicMessages,
  ANTHROPIC_API_VERSION,
  ANTHROPIC_DEFAULT_MAX_TOKENS,
} from './anthropic-adapter';
export { resolveChatCompletionsUrl } from '../chat-completions-client';
