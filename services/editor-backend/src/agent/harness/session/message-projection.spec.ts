import {
  normalizeToolCalls,
  normalizeUsage,
  projectToProviderMessages,
} from './message-projection';
import type { AgentToolCall, MessageLogRow } from './message-log.types';

/**
 * 黄金载荷：provider 原始语义的固定期望值。
 *
 * 关键设计：断言对象必须是这份**固定常量**，不能是入参本身。
 * 若拿投影结果与被改造过的入参互相比，两边一起变就永远相等，
 * 测试会失去意义（本文件第一版就踩了这个坑）。
 */
const GOLDEN = {
  toolCalls: [
    {
      id: 'call_1',
      type: 'function' as const,
      // 多余空格与键序都要原样保留
      function: {
        name: 'capture_viewport',
        arguments: '{ "target" : "3d" , "marks" : true }',
      },
    },
    {
      id: 'call_2',
      type: 'function' as const,
      function: {
        name: 'w3d.update_camera',
        arguments: '{"position":[1.00,2.50,-3.75],"lookAt":"origin"}',
      },
    },
  ],
  reasoningContent: '用户想换视角，先截图确认当前构图。',
  providerContent: [
    { type: 'text' as const, text: '看一下当前场景' },
    {
      type: 'image_url' as const,
      image_url: { url: 'data:image/png;base64,AAAA', detail: 'low' },
    },
    { type: 'text' as const, text: '然后调整相机' },
  ],
};

/** 保真断言：投影结果必须与黄金载荷逐字段等价。 */
function expectFaithful(row: MessageLogRow) {
  const [message] = projectToProviderMessages([row]);

  expect(message.tool_calls).toEqual(GOLDEN.toolCalls);
  expect(message.reasoning_content).toBe(GOLDEN.reasoningContent);
  expect(message.content).toEqual(GOLDEN.providerContent);
}

/** 构造一条"最坏情况"的 assistant 消息：带工具调用、思考内容、图像与文本分段。 */
function buildAssistantRow(): MessageLogRow {
  return {
    role: 'assistant',
    content: null,
    parts: [
      { type: 'text', text: '看一下当前场景' },
      {
        type: 'image',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
        detail: 'low',
      },
      { type: 'text', text: '然后调整相机' },
    ],
    toolCalls: GOLDEN.toolCalls.map((call) => ({
      ...call,
      function: { ...call.function },
    })),
    toolCallId: null,
    reasoningContent: GOLDEN.reasoningContent,
  };
}

describe('message-projection 保真性', () => {
  it('往返保真：工具调用 / 思考内容 / 图像分段全部原样保留', () => {
    expectFaithful(buildAssistantRow());
  });

  it('反重建（负向）：重新序列化 arguments 必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.toolCalls![0].function.arguments = JSON.stringify(
      JSON.parse(rebuilt.toolCalls![0].function.arguments),
    );

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('反重建（负向）：去掉 arguments 里的多余空格必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.toolCalls![0].function.arguments = '{"target":"3d","marks":true}';

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('反重建（负向）：丢掉 reasoning_content 必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.reasoningContent = null;

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('反重建（负向）：丢掉图像分段必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.parts = rebuilt.parts!.filter((part) => part.type === 'text');

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('反重建（负向）：调换 tool_calls 顺序必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.toolCalls = [rebuilt.toolCalls![1], rebuilt.toolCalls![0]];

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('反重建（负向）：改写 tool_call 的 name 必须被断言抓住', () => {
    const rebuilt = buildAssistantRow();
    rebuilt.toolCalls![0].function.name = 'capture_viewport_renamed';

    expect(() => expectFaithful(rebuilt)).toThrow();
  });

  it('额外字段不被裁剪（上游多给的键要留着）', () => {
    const row = buildAssistantRow();
    (row.toolCalls![0] as AgentToolCall & { extra?: string }).extra = 'keep-me';

    const projected = projectToProviderMessages([row])[0];
    expect(
      (projected.tool_calls![0] as AgentToolCall & { extra?: string }).extra,
    ).toBe('keep-me');
  });
});

describe('message-projection 边界与失败模式', () => {
  it('图像只有 fileId 时抛错，绝不静默丢图', () => {
    const row: MessageLogRow = {
      role: 'user',
      content: null,
      parts: [{ type: 'image', mimeType: 'image/png', fileId: 'file-api-1' }],
      toolCalls: null,
      toolCallId: null,
      reasoningContent: null,
    };

    expect(() => projectToProviderMessages([row])).toThrow(/fileId/);
  });

  it('纯文本分段退化为字符串，不给 provider 发无意义的分段数组', () => {
    const row: MessageLogRow = {
      role: 'user',
      content: null,
      parts: [
        { type: 'text', text: 'abc' },
        { type: 'text', text: 'def' },
      ],
      toolCalls: null,
      toolCallId: null,
      reasoningContent: null,
    };

    expect(projectToProviderMessages([row])[0].content).toBe('abcdef');
  });

  it('无 parts 时 content 保持字符串原文（含空串与 null 的区分）', () => {
    const base = {
      role: 'user' as const,
      parts: null,
      toolCalls: null,
      toolCallId: null,
      reasoningContent: null,
    };

    expect(projectToProviderMessages([{ ...base, content: '' }])[0].content).toBe('');
    expect(projectToProviderMessages([{ ...base, content: null }])[0].content).toBeNull();
  });

  it('tool 角色带出配对的 tool_call_id', () => {
    const row: MessageLogRow = {
      role: 'tool',
      content: '{"components":7}',
      parts: null,
      toolCalls: null,
      toolCallId: 'call_1',
      reasoningContent: null,
    };

    const message = projectToProviderMessages([row])[0];
    expect(message.role).toBe('tool');
    expect(message.tool_call_id).toBe('call_1');
    expect(message.content).toBe('{"components":7}');
  });

  it('user 消息不会错误带上 tool_calls / reasoning_content', () => {
    const row: MessageLogRow = {
      role: 'user',
      content: 'hi',
      parts: null,
      toolCalls: [{ id: 'x', type: 'function', function: { name: 'f', arguments: '{}' } }],
      toolCallId: null,
      reasoningContent: 'should-not-leak',
    };

    const message = projectToProviderMessages([row])[0];
    expect(message.tool_calls).toBeUndefined();
    expect(message.reasoning_content).toBeUndefined();
  });
});

describe('normalizeToolCalls', () => {
  it('arguments 是对象时抛错（说明上游已重建过）', () => {
    expect(() =>
      normalizeToolCalls([
        { id: 'c1', type: 'function', function: { name: 'f', arguments: { a: 1 } } },
      ]),
    ).toThrow(/不是字符串/);
  });

  it('缺少 id 或 name 时抛错', () => {
    expect(() =>
      normalizeToolCalls([{ type: 'function', function: { name: 'f', arguments: '{}' } }]),
    ).toThrow(/缺少 id/);
    expect(() =>
      normalizeToolCalls([{ id: 'c1', type: 'function', function: { arguments: '{}' } }]),
    ).toThrow(/缺少 function.name/);
  });

  it('空数组归一化为 null', () => {
    expect(normalizeToolCalls([])).toBeNull();
    expect(normalizeToolCalls(null)).toBeNull();
  });
});

describe('normalizeUsage 三形状兼容', () => {
  it('认 OpenAI 形状的镜像缓存字段', () => {
    const usage = normalizeUsage({
      prompt_tokens: 4546,
      completion_tokens: 13,
      total_tokens: 4559,
      prompt_tokens_details: { cached_tokens: 3584 },
    });

    expect(usage?.promptTokens).toBe(4546);
    expect(usage?.cachedTokens).toBe(3584);
    expect(usage?.raw).toBeDefined();
  });

  it('认 DeepSeek 形状的镜像缓存字段', () => {
    const usage = normalizeUsage({
      prompt_tokens: 1000,
      completion_tokens: 20,
      prompt_cache_hit_tokens: 800,
    });

    expect(usage?.cachedTokens).toBe(800);
  });

  it('认 Anthropic 形状（input/output/cache_read），并算出 total', () => {
    const usage = normalizeUsage({
      input_tokens: 1200,
      output_tokens: 300,
      cache_read_input_tokens: 1024,
    });

    expect(usage?.promptTokens).toBe(1200);
    expect(usage?.completionTokens).toBe(300);
    // Anthropic 响应里没有 total_tokens，缺了会让成本总量恒为 0
    expect(usage?.totalTokens).toBe(1500);
    expect(usage?.cachedTokens).toBe(1024);
  });

  it('**缓存写入不计入 cachedTokens**（cache_creation 是写入而非命中）', () => {
    const usage = normalizeUsage({
      input_tokens: 100,
      output_tokens: 10,
      cache_creation_input_tokens: 50,
    });

    expect(usage?.cachedTokens).toBeUndefined();
  });

  it('两种协议的字段同时出现时以 OpenAI 命名为准（同一份用量不重复计费）', () => {
    const usage = normalizeUsage({
      prompt_tokens: 10,
      input_tokens: 999,
      completion_tokens: 5,
      output_tokens: 999,
      prompt_cache_hit_tokens: 4,
      cache_read_input_tokens: 888,
    });

    expect(usage?.promptTokens).toBe(10);
    expect(usage?.completionTokens).toBe(5);
    expect(usage?.cachedTokens).toBe(4);
  });

  it('缺字段不影响其它字段，非数字值被忽略', () => {
    const usage = normalizeUsage({
      prompt_tokens: 'n/a',
      completion_tokens: 20,
      prompt_tokens_details: {},
    });

    expect(usage?.promptTokens).toBeUndefined();
    expect(usage?.completionTokens).toBe(20);
    expect(usage?.cachedTokens).toBeUndefined();
  });

  it('null 输入返回 null', () => {
    expect(normalizeUsage(null)).toBeNull();
  });
});
