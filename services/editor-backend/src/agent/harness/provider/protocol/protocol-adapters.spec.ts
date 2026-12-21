import type { ProviderMessage } from '../../session/message-log.types';
import { openAIAdapter } from './openai-adapter';
import {
  ANTHROPIC_API_VERSION,
  anthropicAdapter,
  mapAnthropicStopReason,
  resolveAnthropicMessagesUrl,
  toAnthropicMessages,
} from './anthropic-adapter';
import { adapterFor } from './index';

/**
 * 协议适配层的单测。
 *
 * ⚠️ **这些测试不证明 Anthropic 端点真的能用**。它们是协议级校验：请求形状、
 * 字段位置、工具块的合并与往返转换、结束原因映射。手头没有可用的 Anthropic key，
 * 因此**首次接入真实 key 时必须另做一次真机自检**（见
 * `scripts/agent-harness-verify/verify.mjs`）。这里明确标注，避免把"单测通过"
 * 当成"已跑通"。
 *
 * OpenAI 一侧是**行为不变的抽取**，所以测试重点放在"抽取没改变形状"。
 */

function msg(partial: Partial<ProviderMessage> & { role: ProviderMessage['role'] }): ProviderMessage {
  return { content: null, ...partial } as ProviderMessage;
}

describe('adapterFor：按协议取适配器', () => {
  it('anthropic 走 Anthropic 适配器', () => {
    expect(adapterFor('anthropic').protocol).toBe('anthropic');
    expect(adapterFor('ANTHROPIC').protocol).toBe('anthropic');
  });

  it('openai / 未知 / 空值一律走 OpenAI 兼容（宽容的一侧）', () => {
    expect(adapterFor('openai').protocol).toBe('openai');
    expect(adapterFor('openai-compatible').protocol).toBe('openai');
    expect(adapterFor(undefined).protocol).toBe('openai');
    expect(adapterFor('some-new-thing').protocol).toBe('openai');
  });
});

describe('OpenAI 适配器：抽取后行为不变', () => {
  const base = { baseUrl: 'https://relay.example.com', apiKey: 'sk-test' };

  it('端点按 baseUrl 形态补齐，不出现 /v1/v1', () => {
    expect(openAIAdapter.buildHttpRequest({ model: 'm', messages: [] }, base).url).toBe(
      'https://relay.example.com/v1/chat/completions',
    );
    expect(
      openAIAdapter.buildHttpRequest({ model: 'm', messages: [] }, { ...base, baseUrl: 'https://relay.example.com/v1' }).url,
    ).toBe('https://relay.example.com/v1/chat/completions');
    expect(
      openAIAdapter.buildHttpRequest(
        { model: 'm', messages: [] },
        { ...base, baseUrl: 'https://relay.example.com/v1/chat/completions' },
      ).url,
    ).toBe('https://relay.example.com/v1/chat/completions');
  });

  it('用 Bearer 鉴权，工具定义外层包 function', () => {
    const http = openAIAdapter.buildHttpRequest(
      {
        model: 'm',
        messages: [],
        tools: [{ name: 'add_component', description: 'd', parameters: { type: 'object' } }],
        toolChoice: 'required',
      },
      base,
    );

    expect(http.headers.Authorization).toBe('Bearer sk-test');
    expect(http.body.tools).toEqual([
      {
        type: 'function',
        function: { name: 'add_component', description: 'd', parameters: { type: 'object' } },
      },
    ]);
    expect(http.body.tool_choice).toBe('required');
  });

  it('响应里的 finish_reason 原样带出（循环终止只看它）', () => {
    const parsed = openAIAdapter.parseResponse({
      choices: [{ finish_reason: 'length', message: { content: '' } }],
    });
    expect(parsed.turn.finishReason).toBe('length');
    // 空 content 是合法的，不能被当成错误
    expect(parsed.turn.content).toBe('');
  });

  it('缺 choices[0] 时抛错而不是猜一个 finish_reason', () => {
    expect(() => openAIAdapter.parseResponse({})).toThrow(/choices/);
  });

  it('模态检测看的是中立分段 image_url', () => {
    const detected = openAIAdapter.detectModalities([
      msg({
        role: 'user',
        content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }],
      }),
    ]);
    expect(detected.hasImages).toBe(true);
  });
});

describe('Anthropic 适配器：端点与鉴权', () => {
  const base = { baseUrl: 'https://api.anthropic.com', apiKey: 'sk-ant' };

  it('/v1/messages，且鉴权用 x-api-key + anthropic-version（不是 Bearer）', () => {
    const http = anthropicAdapter.buildHttpRequest({ model: 'm', messages: [] }, base);
    expect(http.url).toBe('https://api.anthropic.com/v1/messages');
    expect(http.headers['x-api-key']).toBe('sk-ant');
    expect(http.headers['anthropic-version']).toBe(ANTHROPIC_API_VERSION);
    // 带上 Bearer 会让真正的 Anthropic 端点直接 401
    expect(http.headers.Authorization).toBeUndefined();
  });

  it('端点拼接容忍三种 baseUrl 写法', () => {
    expect(resolveAnthropicMessagesUrl('https://a.com')).toBe('https://a.com/v1/messages');
    expect(resolveAnthropicMessagesUrl('https://a.com/v1')).toBe('https://a.com/v1/messages');
    expect(resolveAnthropicMessagesUrl('https://a.com/v1/messages')).toBe(
      'https://a.com/v1/messages',
    );
    expect(() => resolveAnthropicMessagesUrl('  ')).toThrow(/Base URL/);
  });

  it('max_tokens 必填：调用方没给也要有一个明确默认值', () => {
    const http = anthropicAdapter.buildHttpRequest({ model: 'm', messages: [] }, base);
    expect(typeof http.body.max_tokens).toBe('number');
    expect(http.body.max_tokens).toBeGreaterThan(0);
  });

  it('工具定义用 input_schema，tool_choice 走 Anthropic 词汇', () => {
    const http = anthropicAdapter.buildHttpRequest(
      {
        model: 'm',
        messages: [],
        tools: [{ name: 'search_entities', description: 'd', parameters: { type: 'object' } }],
        toolChoice: 'required',
      },
      base,
    );
    expect(http.body.tools).toEqual([
      { name: 'search_entities', description: 'd', input_schema: { type: 'object' } },
    ]);
    expect(http.body.tool_choice).toEqual({ type: 'any' });
  });
});

describe('Anthropic 适配器：消息结构变形', () => {
  it('system 提到顶层并从 messages 里移除', () => {
    const http = anthropicAdapter.buildHttpRequest(
      {
        model: 'm',
        messages: [
          msg({ role: 'system', content: '你是数字孪生助手' }),
          msg({ role: 'user', content: '把 A 栋空调温度调低' }),
        ],
      },
      { baseUrl: 'https://a.com', apiKey: 'k' },
    );

    expect(http.body.system).toBe('你是数字孪生助手');
    const messages = http.body.messages as Array<{ role: string }>;
    expect(messages.map((m) => m.role)).toEqual(['user']);
  });

  it('多条 system 合并，且不含空值', () => {
    const { system } = toAnthropicMessages([
      msg({ role: 'system', content: 'A' }),
      msg({ role: 'system', content: '' }),
      msg({ role: 'system', content: 'B' }),
      msg({ role: 'user', content: 'hi' }),
    ]);
    expect(system).toBe('A\n\nB');
  });

  it('assistant 的 tool_calls 变成 tool_use 块，arguments 字符串解析成对象', () => {
    const { messages } = toAnthropicMessages([
      msg({
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'set_temperature', arguments: '{"value":24}' },
          },
        ],
      }),
    ]);

    expect(messages).toHaveLength(1);
    expect(messages[0].content).toEqual([
      { type: 'tool_use', id: 'call_1', name: 'set_temperature', input: { value: 24 } },
    ]);
  });

  it('**连续多个工具结果合并进同一条 user 消息**（Anthropic 不接受连续同角色）', () => {
    const { messages } = toAnthropicMessages([
      msg({
        role: 'assistant',
        content: null,
        tool_calls: [
          { id: 'call_1', type: 'function', function: { name: 'a', arguments: '{}' } },
          { id: 'call_2', type: 'function', function: { name: 'b', arguments: '{}' } },
        ],
      }),
      msg({ role: 'tool', content: 'ok-1', tool_call_id: 'call_1' }),
      msg({ role: 'tool', content: 'ok-2', tool_call_id: 'call_2' }),
    ]);

    expect(messages.map((m) => m.role)).toEqual(['assistant', 'user']);
    expect(messages[1].content).toEqual([
      { type: 'tool_result', tool_use_id: 'call_1', content: 'ok-1' },
      { type: 'tool_result', tool_use_id: 'call_2', content: 'ok-2' },
    ]);
  });

  it('工具结果后面还有 user 消息时**不合并**（那会破坏角色交替）', () => {
    const { messages } = toAnthropicMessages([
      msg({ role: 'tool', content: 'ok', tool_call_id: 'call_1' }),
      msg({ role: 'user', content: '继续' }),
    ]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'user']);
    expect(messages[1].content).toEqual([{ type: 'text', text: '继续' }]);
  });

  it('空内容的 assistant 消息被跳过（Anthropic 拒绝空 content）', () => {
    const { messages } = toAnthropicMessages([
      msg({ role: 'user', content: 'hi' }),
      msg({ role: 'assistant', content: '' }),
      msg({ role: 'user', content: 'again' }),
    ]);
    expect(messages.map((m) => m.role)).toEqual(['user', 'user']);
  });
});

describe('Anthropic 适配器：图像往返', () => {
  const base = { baseUrl: 'https://a.com', apiKey: 'k' };

  it('dataURL 拆成 base64 source 的 media_type + data', () => {
    const http = anthropicAdapter.buildHttpRequest(
      {
        model: 'm',
        messages: [
          msg({
            role: 'user',
            content: [
              { type: 'text', text: '这是什么设备' },
              { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } },
            ],
          }),
        ],
      },
      base,
    );

    expect((http.body.messages as any)[0].content).toEqual([
      { type: 'text', text: '这是什么设备' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } },
    ]);
  });

  it('不支持的图像格式**直接拒绝**，而不是发出去换一个 400', () => {
    expect(() =>
      anthropicAdapter.buildHttpRequest(
        {
          model: 'm',
          messages: [
            msg({
              role: 'user',
              content: [{ type: 'image_url', image_url: { url: 'data:image/bmp;base64,AA' } }],
            }),
          ],
        },
        base,
      ),
    ).toThrow(/不支持该图像格式/);
  });

  it('http 图片走 url source', () => {
    const http = anthropicAdapter.buildHttpRequest(
      {
        model: 'm',
        messages: [
          msg({
            role: 'user',
            content: [{ type: 'image_url', image_url: { url: 'https://cdn.example.com/a.png' } }],
          }),
        ],
      },
      base,
    );
    expect((http.body.messages as any)[0].content).toEqual([
      { type: 'image', source: { type: 'url', url: 'https://cdn.example.com/a.png' } },
    ]);
  });

  it('模态检测认的是**中立**的 image_url（用错词汇会永远为 false）', () => {
    expect(
      anthropicAdapter.detectModalities([
        msg({ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } }] }),
      ]).hasImages,
    ).toBe(true);
    expect(anthropicAdapter.detectModalities([msg({ role: 'user', content: '看图' })]).hasImages).toBe(
      false,
    );
  });
});

describe('Anthropic 适配器：响应解析与结束原因映射', () => {
  it('stop_reason 映射到中立 finish_reason', () => {
    expect(mapAnthropicStopReason('tool_use')).toBe('tool_calls');
    expect(mapAnthropicStopReason('end_turn')).toBe('stop');
    expect(mapAnthropicStopReason('stop_sequence')).toBe('stop');
    expect(mapAnthropicStopReason('max_tokens')).toBe('length');
    expect(mapAnthropicStopReason('refusal')).toBe('content_filter');
  });

  it('**缺失 stop_reason 时返回空串而不是 stop**（猜成 stop 会把异常当正常结束）', () => {
    expect(mapAnthropicStopReason(undefined)).toBe('');
    expect(mapAnthropicStopReason(null)).toBe('');
    expect(mapAnthropicStopReason('')).toBe('');
    expect(mapAnthropicStopReason('something_new')).toBe('something_new');
  });

  it('tool_use.input 是对象 → 转成 arguments **字符串**（本项目契约）', () => {
    const parsed = anthropicAdapter.parseResponse({
      stop_reason: 'tool_use',
      content: [
        { type: 'text', text: '好的' },
        { type: 'tool_use', id: 'tu_1', name: 'set_temperature', input: { value: 24, unit: 'C' } },
      ],
      usage: { input_tokens: 10, output_tokens: 5 },
    });

    expect(parsed.turn.finishReason).toBe('tool_calls');
    expect(parsed.turn.content).toBe('好的');
    expect(parsed.turn.toolCalls).toEqual([
      {
        id: 'tu_1',
        type: 'function',
        function: { name: 'set_temperature', arguments: '{"value":24,"unit":"C"}' },
      },
    ]);
    // 契约要求字符串：这里必须能被解析回来，且**绝不能是对象**
    const args = parsed.turn.toolCalls?.[0].function.arguments;
    expect(typeof args).toBe('string');
    expect(JSON.parse(args as string)).toEqual({ value: 24, unit: 'C' });
  });

  it('arguments 字符串能被解析回对象（client → provider 方向）', () => {
    const { messages } = toAnthropicMessages([
      msg({
        role: 'assistant',
        content: null,
        tool_calls: [
          { id: 'c', type: 'function', function: { name: 'n', arguments: '{"a":[1,2],"b":null}' } },
        ],
      }),
    ]);
    expect((messages[0].content[0] as any).input).toEqual({ a: [1, 2], b: null });
  });

  it('usage 三字段归一化，total 由 input+output 算出', () => {
    const parsed = anthropicAdapter.parseResponse({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'ok' }],
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 80 },
    });

    expect(parsed.usage).toMatchObject({
      promptTokens: 100,
      completionTokens: 20,
      totalTokens: 120,
      cachedTokens: 80,
    });
  });

  it('thinking 块被丢弃（消息表存不下 signature），但记录到 reasoningContent 供观测', () => {
    const parsed = anthropicAdapter.parseResponse({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '我先看看…', signature: 'sig' },
        { type: 'text', text: '结果' },
      ],
    });

    expect(parsed.turn.content).toBe('结果');
    expect(parsed.turn.reasoningContent).toBe('我先看看…');
    // 关键：不能把 thinking 混进 content —— 那会被当成正常正文回放
    expect(parsed.turn.content).not.toContain('我先看看');
  });

  it('error 响应体抛错并带出 anthropic error.type', () => {
    try {
      anthropicAdapter.parseResponse({
        type: 'error',
        error: { type: 'overloaded_error', message: 'Overloaded' },
      });
      throw new Error('应当抛错');
    } catch (error) {
      expect((error as Error).message).toBe('Overloaded');
      expect((error as { code?: string }).code).toBe('overloaded_error');
    }
  });

  it('错误文案区分 529（overloaded）与普通 5xx', () => {
    expect(anthropicAdapter.extractErrorText({}, 529)).toBe('overloaded');
    expect(anthropicAdapter.extractErrorText({}, 502)).toBe('Service temporarily unavailable');
    expect(anthropicAdapter.extractErrorText({ error: { message: 'bad', type: 'invalid_request_error' } }, 400)).toBe(
      'bad (invalid_request_error)',
    );
  });
});
