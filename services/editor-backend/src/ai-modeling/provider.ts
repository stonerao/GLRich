import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchWithResponseDeadline } from '../ai/ai-provider-response-deadline';

export const MODELING_MODEL = 'glm-5.3-flash';

export type ModelingContent =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface ModelingToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ModelingMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | ModelingContent[] | null;
  tool_calls?: ModelingToolCall[];
  tool_call_id?: string;
}

export interface ModelingTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

type ProviderResponse = {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: unknown;
      tool_calls?: unknown;
    };
  }>;
};

/** 建模始终使用独立配置，图片和工具回执原样进入同一次多模态会话。 */
@Injectable()
export class ModelingProvider {
  constructor(private readonly config: ConfigService) {}

  settings() {
    const baseUrl = this.config.get<string>('AI_MODELING_BASE_URL')?.trim();
    const apiKey = this.config.get<string>('AI_MODELING_API_KEY')?.trim();
    if (!baseUrl || !apiKey) {
      throw new ServiceUnavailableException(
        '请配置 AI_MODELING_BASE_URL 和 AI_MODELING_API_KEY 以使用 glm-5.3-flash 建模',
      );
    }
    const url = new URL(baseUrl);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      throw new ServiceUnavailableException(
        'AI_MODELING_BASE_URL 必须是有效的 HTTP API 地址',
      );
    }
    url.pathname = url.pathname.replace(/\/$/, '');
    if (!url.pathname.endsWith('/chat/completions')) {
      url.pathname += '/chat/completions';
    }
    return { url: url.toString(), apiKey };
  }

  async complete(
    messages: ModelingMessage[],
    tools?: ModelingTool[],
  ): Promise<ModelingMessage> {
    const settings = this.settings();
    const request = await fetchWithResponseDeadline({
      url: settings.url,
      init: {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${settings.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODELING_MODEL,
          messages,
          stream: false,
          max_tokens: 16384,
          ...(tools?.length
            ? { tools, tool_choice: 'auto', parallel_tool_calls: false }
            : {}),
        }),
      },
      timeoutMs: 180_000,
      timeoutMessage: 'glm-5.3-flash 建模请求超时',
    });
    if (!request.response.ok) {
      request.cancel();
      // 不将服务商响应原文返回用户，避免代理回显凭据或请求图片。
      throw new ServiceUnavailableException(
        `glm-5.3-flash 请求失败（HTTP ${request.response.status}）`,
      );
    }
    const response = await request.consume(
      async (value) => (await value.json()) as ProviderResponse,
    );
    const choice = response.choices?.[0];
    if (!choice?.message || choice.finish_reason === 'length') {
      throw new ServiceUnavailableException('glm-5.3-flash 未返回完整建模结果');
    }
    const content = choice.message.content;
    const calls = choice.message.tool_calls;
    const result: ModelingMessage = {
      role: 'assistant',
      content: typeof content === 'string' ? content : null,
    };
    if (calls !== undefined) {
      if (!Array.isArray(calls) || !calls.every(isToolCall)) {
        throw new ServiceUnavailableException('glm-5.3-flash 工具调用格式无效');
      }
      result.tool_calls = calls;
    }
    if (!result.content?.length && !result.tool_calls?.length) {
      throw new ServiceUnavailableException('glm-5.3-flash 返回了空内容');
    }
    return result;
  }

  async plan(systemPrompt: string, prompt: string, images: string[] = []) {
    const response = await this.complete([
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          ...images.map((url): ModelingContent => ({
            type: 'image_url',
            image_url: { url },
          })),
        ],
      },
    ]);
    if (typeof response.content !== 'string') {
      throw new ServiceUnavailableException('glm-5.3-flash 未返回建模方案');
    }
    return response.content;
  }
}

function isToolCall(value: unknown): value is ModelingToolCall {
  if (!value || typeof value !== 'object') return false;
  const call = value as Record<string, unknown>;
  if (typeof call.id !== 'string' || !call.id || call.type !== 'function')
    return false;
  if (!call.function || typeof call.function !== 'object') return false;
  const fn = call.function as Record<string, unknown>;
  return typeof fn.name === 'string' && typeof fn.arguments === 'string';
}
