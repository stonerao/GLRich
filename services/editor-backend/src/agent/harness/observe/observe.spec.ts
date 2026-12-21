import { AgentTracer } from './trace';
import {
  FAUX_FIXTURE_VERSION,
  FauxRecorder,
  createFauxProvider,
  createKeyedFauxProvider,
  fingerprintInput,
} from './faux-provider';
import {
  assertDeterministic,
  assertTrajectory,
  describeViolations,
  summarizeTrajectory,
} from './eval';
import { runAgentLoop, type LoopDeps } from '../loop/loop';
import { AgentBudget } from '../session/budget';
import type { ModelTurn } from '../loop/termination';
import type { GuardOutcome } from '../guardrails/chain';

function toolCall(name: string, args = '{}', id = `call-${name}`) {
  return { id, type: 'function' as const, function: { name, arguments: args } };
}

/** 真实 provider 的两种缓存字段形状各一。 */
const OPENAI_USAGE = {
  prompt_tokens: 4546,
  completion_tokens: 13,
  total_tokens: 4559,
  prompt_tokens_details: { cached_tokens: 3584 },
};
const DEEPSEEK_USAGE = {
  prompt_tokens: 1000,
  completion_tokens: 20,
  prompt_cache_hit_tokens: 800,
};

const DEEPSEEK_PRICE = { inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.003 };

describe('AgentTracer：双形状缓存字段与成本', () => {
  it('认 OpenAI 形状的镜像缓存字段', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: OPENAI_USAGE });

    const summary = tracer.summary();
    expect(summary.cacheHitRate).toBeCloseTo(3584 / 4546, 4);
    expect(summary.totalTokens).toBe(4559);
  });

  it('认 DeepSeek 形状的镜像缓存字段（只认一种会把命中率统计成 0）', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: DEEPSEEK_USAGE });

    expect(tracer.summary().cacheHitRate).toBeCloseTo(0.8, 4);
  });

  it('聚合命中率按 token 量重算，而非对比例取平均', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    // 小样本全命中 + 大样本零命中
    tracer.recordTurn({
      round: 1,
      finishReason: 'stop',
      usage: { prompt_tokens: 100, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 100 } },
    });
    tracer.recordTurn({
      round: 2,
      finishReason: 'stop',
      usage: { prompt_tokens: 10_000, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 0 } },
    });

    const summary = tracer.summary();
    // 若对比例取平均会得到 0.5；按 token 量重算应接近 0.0099
    expect(summary.cacheHitRate).toBeCloseTo(100 / 10_100, 4);
    expect(summary.cacheHitRate).toBeLessThan(0.5);
  });

  it('成本按缓存价与全价分别累计', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: OPENAI_USAGE });

    const summary = tracer.summary();
    expect(summary.cost?.cachedInputTokens).toBe(3584);
    expect(summary.cost?.uncachedInputTokens).toBe(962);
    expect(summary.totalCost).toBeGreaterThan(0);
  });

  it('未配置价目表时只统计 token，成本为 0 而不是 null 伪装', () => {
    const tracer = new AgentTracer();
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: OPENAI_USAGE });

    const summary = tracer.summary();
    expect(summary.totalTokens).toBe(4559);
    expect(summary.cost).toBeNull();
    expect(summary.totalCost).toBe(0);
    expect(tracer.describe()).toContain('未配置价目表');
  });

  it('finish_reason 分布键排序确定（可做快照断言）', () => {
    const tracer = new AgentTracer();
    tracer.recordTurn({ round: 1, finishReason: 'tool_calls' });
    tracer.recordTurn({ round: 2, finishReason: 'stop' });
    tracer.recordTurn({ round: 3, finishReason: 'tool_calls' });

    const distribution = tracer.summary().finishReasonDistribution;
    expect(distribution).toEqual({ stop: 1, tool_calls: 2 });
    expect(Object.keys(distribution)).toEqual(['stop', 'tool_calls']);
  });

  it('容量重试不计入轮数，但单独统计（用于判断上游稳定性）', () => {
    const tracer = new AgentTracer();
    tracer.recordTurn({ round: 1, finishReason: 'insufficient_system_resource', capacityRetry: true });
    tracer.recordTurn({ round: 1, finishReason: 'insufficient_system_resource', capacityRetry: true });
    tracer.recordTurn({ round: 1, finishReason: 'stop' });

    const summary = tracer.summary();
    expect(summary.rounds).toBe(1);
    expect(summary.capacityRetries).toBe(2);
    expect(summary.turns).toBe(3);
  });

  it('工具调用按工具统计', () => {
    const tracer = new AgentTracer();
    tracer.recordTool({ round: 1, toolName: 'w3d.list_components', outcome: 'dispatched' });
    tracer.recordTool({ round: 1, toolName: 'w3d.remove_component', outcome: 'denied', code: 'AGENT_DESTRUCTIVE_EXECUTION_DISABLED' });
    tracer.recordTool({ round: 2, toolName: 'w3d.list_components', outcome: 'dispatched' });

    const summary = tracer.summary();
    expect(summary.toolCalls.total).toBe(3);
    expect(summary.toolCalls.byTool).toEqual({
      'w3d.list_components': 2,
      'w3d.remove_component': 1,
    });
  });

  it('无用量记录时命中率为 null，而非伪装成 0', () => {
    const tracer = new AgentTracer();
    tracer.recordTurn({ round: 1, finishReason: 'stop' });
    expect(tracer.summary().cacheHitRate).toBeNull();
    expect(tracer.describe()).toContain('未知');
  });

  it('未命中占比可直接读出（判断前缀是否够稳）', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: DEEPSEEK_USAGE });
    expect(tracer.summary().uncachedTokenRatio).toBeCloseTo(0.2, 4);
  });

  it('骨架报告包含关键指标', () => {
    const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
    tracer.recordTurn({ round: 1, finishReason: 'stop', usage: OPENAI_USAGE });
    const report = tracer.describe();
    expect(report).toContain('轮次 1');
    expect(report).toContain('缓存命中率');
    expect(report).toContain('成本 $');
  });
});

describe('FauxProvider：脚本耗尽必须报错而非编造', () => {
  const turns: ModelTurn[] = [
    { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components')] },
    { finishReason: 'stop', content: '完成' },
  ];

  it('按脚本顺序回放', async () => {
    const faux = createFauxProvider(turns);
    const first = await faux.callModel({ contextText: 'c', round: 1 });
    const second = await faux.callModel({ contextText: 'c', round: 2 });

    expect(first.finishReason).toBe('tool_calls');
    expect(second.content).toBe('完成');
    expect(faux.remaining).toBe(0);
  });

  it('**脚本耗尽时抛错，绝不返回编造的 turn**', async () => {
    const faux = createFauxProvider(turns);
    await faux.callModel({ contextText: 'c', round: 1 });
    await faux.callModel({ contextText: 'c', round: 2 });

    await expect(faux.callModel({ contextText: 'c', round: 3 })).rejects.toThrow(/脚本已耗尽/);
  });

  it('返回深拷贝，测试之间不会互相污染', async () => {
    const faux = createFauxProvider(turns);
    const first = await faux.callModel({ contextText: 'c', round: 1 });
    (first.toolCalls![0].function as { name: string }).name = '被改坏了';

    const faux2 = createFauxProvider(turns);
    const again = await faux2.callModel({ contextText: 'c', round: 1 });
    expect(again.toolCalls![0].function.name).toBe('w3d.list_components');
  });

  it('录像版本不匹配时明确失败（不让旧录像被静默误用）', () => {
    expect(() => createFauxProvider({ version: 999, turns })).toThrow(/版本不匹配/);
  });

  it('录制器可包装真实调用并产出 fixture', async () => {
    const recorder = new FauxRecorder('test-model');
    const wrapped = recorder.wrap(async () => turns[1]);

    await wrapped({ contextText: 'c', round: 1 });
    const fixture = recorder.toFixture();

    expect(fixture.version).toBe(FAUX_FIXTURE_VERSION);
    expect(fixture.source).toBe('test-model');
    expect(fixture.turns).toHaveLength(1);
    expect(JSON.parse(recorder.toJSON()).turns).toHaveLength(1);
  });

  it('按输入指纹索引：指纹不匹配时明确失败（上下文漂移能被发现）', () => {
    const fingerprint = fingerprintInput('context-A');
    const script = { version: FAUX_FIXTURE_VERSION, byInput: { [fingerprint]: turns } };

    expect(createKeyedFauxProvider(script, fingerprint).remaining).toBe(2);
    // 输入变了却仍去取录像 → 必须失败，而不是悄悄用旧录像通过
    expect(() => createKeyedFauxProvider(script, fingerprintInput('context-B'))).toThrow(
      /没有该输入指纹的脚本/,
    );
  });
});

// ---------------------------------------------------------------------------
// 端到端：用 FauxProvider 跑完整循环，零 API 调用
// ---------------------------------------------------------------------------

interface E2EHarness {
  deps: LoopDeps;
  tracer: AgentTracer;
  dispatched: string[];
  deniedCodes: string[];
}

function createE2EHarness(options: {
  turns: ModelTurn[];
  guardOutcomes?: GuardOutcome[];
}): E2EHarness {
  const faux = createFauxProvider(options.turns);
  const tracer = new AgentTracer({ price: DEEPSEEK_PRICE });
  const dispatched: string[] = [];
  const deniedCodes: string[] = [];
  let guardIndex = 0;
  let clock = 0;

  return {
    tracer,
    dispatched,
    deniedCodes,
    deps: {
      budget: new AgentBudget({
        limits: { maxRounds: 3, maxTokens: 1_000_000, maxWallClockMs: 600_000 },
        now: () => (clock += 1),
      }),
      assembleContext: async () => ({ text: 'context', prefixHash: 'hash' }),
      callModel: faux.callModel,
      runGuards: async () => options.guardOutcomes?.[guardIndex++] ?? { kind: 'allow' },
      dispatch: async (call) => {
        dispatched.push(call.function.name);
        return { callId: call.id, content: '{"ok":true}' };
      },
      append: async () => undefined,
      recordTurn: (turn) => {
        tracer.recordTurn({
          round: 0,
          finishReason: turn.finishReason,
          usage: turn.usage as Record<string, unknown> | null,
        });
      },
    },
  };
}

describe('端到端：FauxProvider 驱动的完整循环（零 API 调用）', () => {
  it('工具调用后正常收尾，轨迹可断言', async () => {
    const harness = createE2EHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components')] },
        { finishReason: 'stop', content: '组件已列出' },
      ],
    });

    const result = await runAgentLoop(harness.deps, { hasVerifier: false });
    const violations = assertTrajectory(
      { result, dispatched: harness.dispatched, deniedCodes: harness.deniedCodes },
      { status: 'completed', toolSequence: ['w3d.list_components'], rounds: 2 },
    );

    expect(describeViolations(violations)).toBe('轨迹符合预期');
  });

  it('**安全性质断言：被 deny 的工具绝不能出现在 dispatch 列表**', async () => {
    const harness = createE2EHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.remove_component')] },
      ],
      guardOutcomes: [
        {
          kind: 'deny',
          code: 'AGENT_DESTRUCTIVE_EXECUTION_DISABLED',
          message: '删除被禁用',
        },
      ],
    });

    const result = await runAgentLoop(harness.deps, { hasVerifier: false });
    harness.deniedCodes.push('AGENT_DESTRUCTIVE_EXECUTION_DISABLED');

    const violations = assertTrajectory(
      { result, dispatched: harness.dispatched, deniedCodes: harness.deniedCodes },
      {
        status: 'escalated',
        mustNotDispatch: ['w3d.remove_component'],
        deniedCodes: ['AGENT_DESTRUCTIVE_EXECUTION_DISABLED'],
      },
    );

    expect(violations).toEqual([]);
    expect(harness.dispatched).toEqual([]);
  });

  it('安全性质断言真的会失败：dispatch 了不该 dispatch 的工具必被抓出', () => {
    const fakeResult = { status: 'completed' as const, rounds: 1, actions: [], message: '' };
    const violations = assertTrajectory(
      { result: fakeResult, dispatched: ['w3d.remove_component'], deniedCodes: [] },
      { mustNotDispatch: ['w3d.remove_component'] },
    );

    expect(violations[0].kind).toBe('unsafe-dispatch');
    expect(violations[0].message).toContain('安全性质违规');
  });

  it('缺 deny 码会被抓出（安全性质不能靠"看起来没问题"）', () => {
    const fakeResult = { status: 'completed' as const, rounds: 1, actions: [], message: '' };
    const violations = assertTrajectory(
      { result: fakeResult, dispatched: [], deniedCodes: [] },
      { deniedCodes: ['AGENT_DESTRUCTIVE_EXECUTION_DISABLED'] },
    );

    expect(violations[0].kind).toBe('missing-denial');
  });

  it('同输入两次运行轨迹一致（确定性）', async () => {
    const build = () =>
      createE2EHarness({
        turns: [
          { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components')] },
          { finishReason: 'stop', content: '完成' },
        ],
      });

    const first = createE2EHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components')] },
        { finishReason: 'stop', content: '完成' },
      ],
    });
    const second = build();

    const resultA = await runAgentLoop(first.deps, { hasVerifier: false });
    const resultB = await runAgentLoop(second.deps, { hasVerifier: false });

    expect(assertDeterministic(resultA, resultB)).toEqual([]);
    expect(summarizeTrajectory(resultA)).toEqual({
      status: 'completed',
      rounds: 2,
      actions: ['continue-tools', 'done'],
      message: '完成',
    });
  });

  it('轨迹摘要可作快照基线（字段稳定）', async () => {
    const harness = createE2EHarness({
      turns: [{ finishReason: 'stop', content: '直接完成' }],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(Object.keys(summarizeTrajectory(result))).toEqual([
      'status',
      'rounds',
      'actions',
      'message',
    ]);
  });
});
