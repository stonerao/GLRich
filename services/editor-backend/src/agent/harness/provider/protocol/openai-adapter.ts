import type {
  ProtocolAdapter,
  ProtocolCallContext,
  ProtocolHttpRequest,
  ProtocolRequest,
  ProtocolResponse,
} from './types';
import {
  buildChatCompletionsBody,
  detectRequestModalities,
  parseChatCompletionsResponse,
  resolveChatCompletionsUrl,
  type ChatCompletionsTool,
} from '../chat-completions-client';

/** 兼容端点沿用原请求格式，官方模型的参数差异只在发送前处理。 */

export const openAIAdapter: ProtocolAdapter = {
  protocol: 'openai',

  buildHttpRequest(
    request: ProtocolRequest,
    context: ProtocolCallContext,
  ): ProtocolHttpRequest {
    const tools: ChatCompletionsTool[] | undefined = request.tools?.length
      ? request.tools.map((tool) => ({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
          },
        }))
      : undefined;

    const body = buildChatCompletionsBody({
      model: request.model,
      messages: request.messages,
      tools,
      toolChoice: request.toolChoice,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
    });

    const url = resolveChatCompletionsUrl(context.baseUrl);
    if (
      url === 'https://api.openai.com/v1/chat/completions' &&
      /^gpt-6(?:[.-]|$)/.test(request.model)
    ) {
      body.max_completion_tokens = body.max_tokens;
      delete body.max_tokens;
      delete body.temperature;
    }

    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${context.apiKey}`,
      },
      body,
    };
  },

  parseResponse(json: unknown): ProtocolResponse {
    const parsed = parseChatCompletionsResponse(json);
    return { turn: parsed.turn, usage: parsed.usage };
  },

  extractErrorText(json: unknown, status: number): string {
    const message = (json as { error?: { message?: unknown } })?.error?.message;
    if (typeof message === 'string' && message) return message;
    if (status === 502 || status === 503 || status === 504) {
      return 'Service temporarily unavailable';
    }
    return `provider 返回 HTTP ${status}`;
  },

  detectModalities(messages) {
    return detectRequestModalities(messages);
  },
};
