import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  STRICT_UNSUPPORTED_KEYWORDS,
  findDroppedConstraints,
  toWireJsonSchema,
  biQueryRequestSchema,
  componentCapabilitySchema,
} from '../schemas/index';
import {
  agentMessageImagePartSchema,
  agentMessageLogEntrySchema,
  agentToolCallSchema,
  computeCacheHitRate,
  agentCapabilitySetSchema,
  requiresCrossTargetTransaction,
  describeCapabilitySet,
} from '../schemas/index';

/** 递归收集一份 JSON Schema 里出现的所有键名。 */
function collectKeys(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) {
    node.forEach((item) => collectKeys(item, found));
    return found;
  }
  if (!node || typeof node !== 'object') return found;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    found.add(key);
    collectKeys(value, found);
  }
  return found;
}

describe('toWireJsonSchema 纪律：约束不得被静默丢弃', () => {
  it('复合分析保留至多 32 项数据所有权，枚举和配置白名单仍校验', () => {
    const capability = { version: 1, purpose: '复合分析', keywords: [], configuration: [], data: { shape: 'dataset', description: '可信来源字段', ownedPaths: Array.from({ length: 32 }, (_, index) => `option.field${index}`) }, dependencies: [], limitations: [] };
    expect(componentCapabilitySchema.safeParse(capability).success).toBe(true);
    expect(componentCapabilitySchema.safeParse({ ...capability, data: { ...capability.data, ownedPaths: Array(33).fill('option.dataset') } }).success).toBe(false);
    expect(componentCapabilitySchema.safeParse({ ...capability, configuration: [{ path: 'option.mode', type: 'enum', values: [], description: '无枚举' }] }).success).toBe(false);
  });
  it('完整分析类别集允许 4096 个原生值，仍拒绝超限、对象或任意 SQL', () => {
    const request = { kind: 'records', accessCode: 'owned', rowKey: 'id', fields: ['id'], filters: [{ field: 'cause', operator: 'values', values: Array.from({ length: 4096 }, (_, index) => index) }] };
    expect(biQueryRequestSchema.parse(request).filters[0].operator).toBe('values');
    expect(biQueryRequestSchema.safeParse({ ...request, filters: [{ ...request.filters[0], values: Array(4097).fill(0) }] }).success).toBe(false);
    expect(biQueryRequestSchema.safeParse({ ...request, filters: [{ ...request.filters[0], values: [{ id: 'invented' }] }] }).success).toBe(false);
    expect(biQueryRequestSchema.safeParse({ ...request, sql: 'SELECT * FROM secret' }).success).toBe(false);
  });
  it('纯字段的 Wire Schema 正常转换', () => {
    const schema = z.object({ target: z.string(), marks: z.boolean() });
    const { schema: json, droppedConstraints } = toWireJsonSchema(schema);

    expect(json).toMatchObject({ type: 'object' });
    expect(droppedConstraints).toEqual([]);
  });

  it('refine 会被 zod 静默丢弃，因此必须由我们抛错拦住', () => {
    const schema = z.object({
      name: z.string().refine((value) => value.length > 3),
    });

    // 先确认前提成立：zod 自己不报错，确实静默丢弃
    expect(() => z.toJSONSchema(schema)).not.toThrow();

    // 我们的转换器必须拦住它
    expect(() => toWireJsonSchema(schema)).toThrow(/无法下发给模型的约束/);
  });

  it('superRefine 同样被拦住', () => {
    const schema = z
      .object({ a: z.string() })
      .superRefine(() => undefined);

    expect(() => toWireJsonSchema(schema)).toThrow(/无法下发给模型的约束/);
  });

  it('嵌套与数组内的约束也能定位到具体路径', () => {
    const schema = z.object({
      items: z.array(
        z.object({
          name: z.string().min(2),
          tags: z.array(z.string().regex(/^[a-z]+$/)),
        }),
      ),
    });

    const issues = findDroppedConstraints(schema);
    const paths = issues.map((issue) => issue.path);

    expect(paths).toContain('root.items[].name');
    expect(paths).toContain('root.items[].tags[]');
  });

  it('显式放行后转换成功，并返回被丢弃的清单供审计', () => {
    const schema = z.object({ name: z.string().min(2) });
    const result = toWireJsonSchema(schema, { allowDroppedConstraints: true });

    expect(result.droppedConstraints.length).toBeGreaterThan(0);
    expect(result.droppedConstraints[0].kind).toContain('MinLength');
    expect(result.schema).toMatchObject({ type: 'object' });
  });

  it('transform 直接抛错（zod 本身也不支持表示）', () => {
    const schema = z.string().transform((value) => value.trim());
    expect(() => toWireJsonSchema(schema, { allowDroppedConstraints: true })).toThrow();
  });

  it('date 在 unrepresentable:throw 下抛错，而不是静默降级', () => {
    expect(() =>
      toWireJsonSchema(z.object({ at: z.date() }), { allowDroppedConstraints: true }),
    ).toThrow(/Date/);
  });

  it('去掉 $schema 方言声明', () => {
    const { schema: json } = toWireJsonSchema(z.object({ a: z.string() }));
    expect(collectKeys(json).has('$schema')).toBe(false);
  });
});

describe('toWireJsonSchema strict 模式：DeepSeek 兼容清洗', () => {
  it('清洗后不含任何 DeepSeek 不支持的关键字', () => {
    const schema = z.object({
      name: z.string().min(2).max(10),
      tags: z.array(z.string()).max(3),
      level: z.union([z.literal('a'), z.literal('b')]),
    });

    const { schema: json } = toWireJsonSchema(schema, {
      strict: true,
      allowDroppedConstraints: true,
    });

    const keys = collectKeys(json);
    const offenders = STRICT_UNSUPPORTED_KEYWORDS.filter((keyword) =>
      keys.has(keyword),
    );
    expect(offenders).toEqual([]);
  });

  it('所有对象属性都进入 required（strict 模式的硬要求）', () => {
    const schema = z.object({ a: z.string(), b: z.string().optional() });

    const { schema: json } = toWireJsonSchema(schema, { strict: true });
    expect(json.required).toEqual(['a', 'b']);
  });

  it('原本可选的属性转为可空，保留"可以不填"的语义', () => {
    const schema = z.object({ a: z.string(), b: z.string().optional() });

    const { schema: json } = toWireJsonSchema(schema, { strict: true });
    const properties = json.properties as Record<string, unknown>;

    expect(properties.b).toEqual({
      anyOf: [{ type: 'string' }, { type: 'null' }],
    });
    // 原本必填的属性不被改写
    expect(properties.a).toEqual({ type: 'string' });
  });

  it('discriminatedUnion 的 oneOf/const 被改写为 anyOf/enum', () => {
    const schema = z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('add'), value: z.string() }),
      z.object({ kind: z.literal('remove'), value: z.string() }),
    ]);

    const { schema: json } = toWireJsonSchema(schema, { strict: true });
    const keys = collectKeys(json);

    expect(keys.has('oneOf')).toBe(false);
    expect(keys.has('const')).toBe(false);
    expect(keys.has('anyOf')).toBe(true);
  });

  it('每个 object 都显式拒绝额外属性', () => {
    const schema = z.object({
      nested: z.object({ inner: z.string() }),
    });

    const { schema: json } = toWireJsonSchema(schema, { strict: true });
    const nested = (json.properties as Record<string, unknown>)
      .nested as Record<string, unknown>;

    expect(json.additionalProperties).toBe(false);
    expect(nested.additionalProperties).toBe(false);
  });
});

describe('消息契约 Domain 约束', () => {
  it('图像分段没有任何可引用来源时拒绝', () => {
    const result = agentMessageImagePartSchema.safeParse({
      type: 'image',
      mimeType: 'image/png',
    });
    expect(result.success).toBe(false);
  });

  it('fileId-only 的图像分段在 Domain 层合法（但后端投影层会拒绝下发）', () => {
    const result = agentMessageImagePartSchema.safeParse({
      type: 'image',
      mimeType: 'image/png',
      fileId: 'file-api-1',
    });
    // 两层刻意区分：Domain 允许存储，投影层拒绝发送，避免静默丢图。
    expect(result.success).toBe(true);
  });

  it('tool_call 的 arguments 必须是字符串', () => {
    expect(
      agentToolCallSchema.safeParse({
        id: 'c1',
        type: 'function',
        function: { name: 'f', arguments: { a: 1 } },
      }).success,
    ).toBe(false);

    expect(
      agentToolCallSchema.safeParse({
        id: 'c1',
        type: 'function',
        function: { name: 'f', arguments: '{"a":1}' },
      }).success,
    ).toBe(true);
  });

  it('role=tool 缺 toolCallId 时拒绝', () => {
    const result = agentMessageLogEntrySchema.safeParse({
      role: 'tool',
      content: '{}',
      parts: null,
      toolCalls: null,
      toolCallId: null,
      reasoningContent: null,
    });
    expect(result.success).toBe(false);
  });

  it('非 assistant 携带 toolCalls 时拒绝', () => {
    const result = agentMessageLogEntrySchema.safeParse({
      role: 'user',
      content: 'hi',
      parts: null,
      toolCalls: [{ id: 'c1', type: 'function', function: { name: 'f', arguments: '{}' } }],
      toolCallId: null,
      reasoningContent: null,
    });
    expect(result.success).toBe(false);
  });

  it('合法 assistant 工具消息通过', () => {
    const result = agentMessageLogEntrySchema.safeParse({
      role: 'assistant',
      content: null,
      parts: null,
      toolCalls: [{ id: 'c1', type: 'function', function: { name: 'f', arguments: '{}' } }],
      toolCallId: null,
      reasoningContent: '先截图确认构图',
    });
    expect(result.success).toBe(true);
  });
});

describe('computeCacheHitRate', () => {
  it('计算命中率（成本第一指标）', () => {
    expect(computeCacheHitRate({ promptTokens: 4546, cachedTokens: 3584 })).toBeCloseTo(
      0.7883,
      3,
    );
  });

  it('缺字段时返回 null 而不是 0，避免把"未知"统计成"未命中"', () => {
    expect(computeCacheHitRate(null)).toBeNull();
    expect(computeCacheHitRate({ promptTokens: 100 })).toBeNull();
    expect(computeCacheHitRate({ cachedTokens: 10 })).toBeNull();
  });
});

describe('能力集合：跨域是常态，不是例外', () => {
  it('集合去重并排序（同输入同输出）', () => {
    expect(agentCapabilitySetSchema.parse(['W3D', 'DATA', 'W3D'])).toEqual(['DATA', 'W3D']);
  });

  it('空集合被拒绝（空集合无法表达任何可作用范围）', () => {
    expect(agentCapabilitySetSchema.safeParse([]).success).toBe(false);
  });

  it('数字孪生的典型跨域任务能表达为一个集合', () => {
    // 「把 A 栋传感器数据接到三维模型，并在大屏做热力图」
    const parsed = agentCapabilitySetSchema.safeParse(['DATA', 'W3D', 'CHART']);
    expect(parsed.success).toBe(true);
    expect(requiresCrossTargetTransaction(parsed.data!)).toBe(true);
  });

  it('单目标不需要跨端事务', () => {
    expect(requiresCrossTargetTransaction(['W3D'])).toBe(false);
    expect(requiresCrossTargetTransaction(['W3D', 'ASSET'])).toBe(false);
  });

  it('多个写入目标必须走跨端事务（否则会出现静默的部分成功）', () => {
    expect(requiresCrossTargetTransaction(['W3D', 'CHART'])).toBe(true);
    expect(requiresCrossTargetTransaction(['W3D', 'DATA'])).toBe(true);
    expect(requiresCrossTargetTransaction(['CHART', 'PAGE', 'DATA'])).toBe(true);
  });

  it('集合描述可读', () => {
    expect(describeCapabilitySet(['W3D', 'CHART'])).toBe('大屏 + 三维场景');
    expect(describeCapabilitySet(['DATA'])).toBe('数据接入');
  });
});
