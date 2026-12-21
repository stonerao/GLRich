import type { ProviderMessage } from '../session/message-log.types';
import { callChatCompletions } from './chat-completions-client';
import { callModel } from './model-client';
import { MISSING_MODALITY_CODE } from './chat-completions-client';

/**
 * 按协议分派的模型客户端。
 *
 * 这一层的价值是：调用方（主循环）不再出现 `if (protocol === ...)` 分支，
 * 而 OpenAI / Anthropic 共用同一套超时、重试、模态校验与 usage 归一化。
 * 因此测试重点是**分派正确**与**共性逻辑没有因分派而走样**。
 *
 * ⚠️ Anthropic 分支的"能连上真实端点"**未被验证**（无可用 key），
 * 这里只验证请求/解析的形状。
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const userMessage: ProviderMessage[] = [{ role: 'user', content: '把 A 栋空调调到 24 度' }];

describe('callModel：按协议分派端点', () => {
  it('openai 协议打到 /v1/chat/completions', async () => {
    let seenUrl = '';
    const fetchImpl = (async (url: string) => {
      seenUrl = url;
      return jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: '好' } }] });
    }) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'deepseek-flash', messages: userMessage },
      { protocol: 'openai', baseUrl: 'https://api.deepseek.com', apiKey: 'k', fetchImpl },
    );

    expect(seenUrl).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(result.protocol).toBe('openai');
    expect(result.turn.content).toBe('好');
  });

  it('anthropic 协议打到 /v1/messages，并带 x-api-key', async () => {
    let seenUrl = '';
    let seenHeaders: Record<string, string> = {};
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seenUrl = url;
      seenHeaders = init.headers as Record<string, string>;
      return jsonResponse({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: '好' }],
      });
    }) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'claude-sonnet-4-5', messages: userMessage },
      { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant', fetchImpl },
    );

    expect(seenUrl).toBe('https://api.anthropic.com/v1/messages');
    expect(seenHeaders['x-api-key']).toBe('sk-ant');
    expect(result.protocol).toBe('anthropic');
    expect(result.turn.content).toBe('好');
  });

  it('未知协议按 openai 处理（不抛错，避免用户无法自诊）', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] })) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'm', messages: userMessage },
      { protocol: 'whatever', baseUrl: 'https://x.com', apiKey: 'k', fetchImpl },
    );

    expect(result.protocol).toBe('openai');
    expect(result.url).toContain('/chat/completions');
  });
});

describe('callModel：OpenAI 路径与既有客户端行为一致', () => {
  it('同一份响应经两条路径得到同样的 turn（抽取没走样）', async () => {
    const payload = {
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            content: null,
            tool_calls: [
              { id: 'call_1', type: 'function', function: { name: 'a', arguments: '{"x":1}' } },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    };

    const options = { baseUrl: 'https://api.example.com', apiKey: 'k' };
    const viaChat = await callChatCompletions(
      { model: 'm', messages: userMessage },
      { ...options, fetchImpl: (async () => jsonResponse(payload)) as unknown as typeof fetch },
    );
    const viaModel = await callModel(
      { model: 'm', messages: userMessage },
      { protocol: 'openai', ...options, fetchImpl: (async () => jsonResponse(payload)) as unknown as typeof fetch },
    );

    expect(viaModel.turn).toEqual(viaChat.turn);
    expect(viaModel.usage).toEqual(viaChat.usage);
  });
});

describe('callModel：发送前的模态校验对两种协议都生效', () => {
  const imageMessages: ProviderMessage[] = [
    {
      role: 'user',
      content: [
        { type: 'text', text: '看图' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
      ],
    },
  ];

  it.each(['openai', 'anthropic'] as const)(
    '%s：模型只声明 text 时**不发出请求**并给出可执行错误',
    async (protocol) => {
      let called = false;
      const fetchImpl = (async () => {
        called = true;
        return jsonResponse({});
      }) as unknown as typeof fetch;

      try {
        await callModel(
          { model: 'm', messages: imageMessages },
          {
            protocol,
            baseUrl: 'https://api.example.com',
            apiKey: 'k',
            fetchImpl,
            declaredModalities: ['text'],
          },
        );
        throw new Error('应当抛错');
      } catch (error) {
        expect((error as Error).message).toMatch(/未声明支持图像/);
        expect((error as { code?: string }).code).toBe(MISSING_MODALITY_CODE);
      }

      // 关键：一次 HTTP 都没发出去
      expect(called).toBe(false);
    },
  );

  it('声明了 image 就正常发出，并回报本轮携带的模态', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] })) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'm', messages: imageMessages },
      {
        protocol: 'openai',
        baseUrl: 'https://api.example.com',
        apiKey: 'k',
        fetchImpl,
        declaredModalities: ['text', 'image'],
      },
    );

    expect(result.modalities).toEqual({ hasImages: true, hasVideo: false });
  });
});

describe('callModel：usage 归一化（Anthropic 形状）', () => {
  it('input/output/cache_read → prompt/completion/cached/total', async () => {
    const fetchImpl = (async () =>
      jsonResponse({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'ok' }],
        usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 80 },
      })) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'm', messages: userMessage },
      { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'k', fetchImpl },
    );

    expect(result.usage).toMatchObject({
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
      cachedTokens: 80,
    });
  });

  it('没有 usage 字段时返回 null，而不是造一个全 0 的用量', async () => {
    const fetchImpl = (async () =>
      jsonResponse({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] })) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'm', messages: userMessage },
      { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'k', fetchImpl },
    );

    expect(result.usage).toBeNull();
  });
});

describe('callModel：重试与错误文案', () => {
  it('容量类错误（503）会重试，且成功后 attempts > 1', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) return jsonResponse({ error: { message: 'busy' } }, 503);
      return jsonResponse({ stop_reason: 'end_turn', content: [{ type: 'text', text: '好了' }] });
    }) as unknown as typeof fetch;

    const result = await callModel(
      { model: 'm', messages: userMessage },
      {
        protocol: 'anthropic',
        baseUrl: 'https://api.anthropic.com',
        apiKey: 'k',
        fetchImpl,
        // 退避窗口由 retry-policy 决定，这里注入固定随机源让每次退避长度可预期
        random: () => 0.5,
      },
    );

    expect(calls).toBeGreaterThan(1);
    expect(result.attempts).toBe(calls);
    expect(result.turn.content).toBe('好了');
  }, 70_000);

  it('不可重试的错误立刻抛出，且文案来自该协议自己的解析', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      return jsonResponse(
        { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
        401,
      );
    }) as unknown as typeof fetch;

    await expect(
      callModel(
        { model: 'm', messages: userMessage },
        { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'bad', fetchImpl },
      ),
    ).rejects.toThrow(/invalid x-api-key/);

    expect(calls).toBe(1);
  });
});
