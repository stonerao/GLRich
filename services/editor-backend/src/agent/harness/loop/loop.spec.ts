import {
  countsAsFailure,
  consumesBudget,
  decideTurnAction,
  type ModelTurn,
  type TurnAction,
} from './termination';
import {
  isNoProgress,
  levenshtein,
  quantizeArguments,
  signToolCalls,
} from './no-progress';
import { runAgentLoop, type LoopDeps } from './loop';
import { AgentBudget } from '../session/budget';
import type { GuardOutcome } from '../guardrails/chain';
import type { VerificationOutcome } from '../perceive/verifier';

function toolCall(name: string, args: string, id = `call-${name}`) {
  return { id, type: 'function' as const, function: { name, arguments: args } };
}

describe('termination：终止只读 finish_reason', () => {
  it('tool_calls 走工具路径', () => {
    const action = decideTurnAction(
      { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components', '{}')] },
      { hasVerifier: false },
    );
    expect(action.kind).toBe('continue-tools');
  });

  it('声称 tool_calls 却没有调用时转人工，不空转', () => {
    const action = decideTurnAction(
      { finishReason: 'tool_calls', content: null, toolCalls: [] },
      { hasVerifier: false },
    );
    expect(action.kind).toBe('escalate');
    if (action.kind !== 'escalate') return;
    expect(action.reason).toContain('空转');
  });

  it('**空 content + stop 是合法组合**（实测假阳性）', () => {
    // 若按"有无内容"判断，这里会被误判为失败
    const action = decideTurnAction(
      { finishReason: 'stop', content: '' },
      { hasVerifier: false },
    );
    expect(action.kind).toBe('done');
  });

  it('有验证器时 stop 走验证而非直接完成', () => {
    expect(decideTurnAction({ finishReason: 'stop', content: '好了' }, { hasVerifier: true }).kind).toBe(
      'verify',
    );
  });

  it('length 走压缩重试', () => {
    expect(decideTurnAction({ finishReason: 'length', content: 'x' }, { hasVerifier: false }).kind).toBe(
      'compact-and-retry',
    );
  });

  it('insufficient_system_resource 走容量重试', () => {
    expect(
      decideTurnAction({ finishReason: 'insufficient_system_resource', content: null }, { hasVerifier: false })
        .kind,
    ).toBe('capacity-retry');
  });

  it('content_filter 转人工', () => {
    expect(decideTurnAction({ finishReason: 'content_filter', content: null }, { hasVerifier: false }).kind).toBe(
      'escalate',
    );
  });

  it('**未知 finish_reason 一律转人工，绝不当作完成**', () => {
    const action = decideTurnAction({ finishReason: 'something_new', content: '看着挺好' }, { hasVerifier: false });
    expect(action.kind).toBe('escalate');
    if (action.kind !== 'escalate') return;
    expect(action.reason).toContain('something_new');
  });

  it('预算语义：同轮工具调用与容量重试都不消耗轮次', () => {
    const actions: TurnAction[] = [
      { kind: 'continue-tools', toolCalls: [toolCall('f', '{}')] },
      { kind: 'capacity-retry', hint: '' },
      { kind: 'compact-and-retry', hint: '' },
      { kind: 'verify' },
      { kind: 'done' },
      { kind: 'escalate', reason: '' },
    ];
    expect(actions.map(consumesBudget)).toEqual([false, false, true, true, true, false]);
    expect(consumesBudget({ kind: 'capacity-retry', hint: '' })).toBe(false);
  });

  it('只有 escalate 计入失败统计', () => {
    expect(countsAsFailure({ kind: 'escalate', reason: '' })).toBe(true);
    expect(countsAsFailure({ kind: 'capacity-retry', hint: '' })).toBe(false);
    expect(countsAsFailure({ kind: 'done' })).toBe(false);
  });
});

describe('no-progress：模糊等价才抓得住打转', () => {
  it('参数完全相同判为无进展', () => {
    const a = signToolCalls([toolCall('w3d.update_camera', '{"x":100,"y":200}')]);
    const b = signToolCalls([toolCall('w3d.update_camera', '{"x":100,"y":200}')]);
    expect(isNoProgress(a, b).stuck).toBe(true);
  });

  it('坐标只挪几像素仍判为无进展（精确相等抓不住）', () => {
    const a = signToolCalls([toolCall('w3d.update_camera', '{"x":100,"y":200}')]);
    const b = signToolCalls([toolCall('w3d.update_camera', '{"x":102,"y":203}')]);
    const result = isNoProgress(a, b);
    expect(result.stuck).toBe(true);
    expect(result.reason).toContain('无进展');
  });

  it('坐标变化超出容差则视为有进展', () => {
    const a = signToolCalls([toolCall('w3d.update_camera', '{"x":100,"y":200}')]);
    const b = signToolCalls([toolCall('w3d.update_camera', '{"x":140,"y":260}')]);
    expect(isNoProgress(a, b).stuck).toBe(false);
  });

  it('文字只改一两个字仍判为无进展（错别字/同义改写）', () => {
    const a = signToolCalls([toolCall('chart.fill_data_binding_draft', '{"slot":"温度显示"}')]);
    const b = signToolCalls([toolCall('chart.fill_data_binding_draft', '{"slot":"温度显视"}')]);
    expect(isNoProgress(a, b).stuck).toBe(true);
  });

  it('工具名不同则不算无进展', () => {
    const a = signToolCalls([toolCall('w3d.add_component', '{}')]);
    const b = signToolCalls([toolCall('w3d.remove_component', '{}')]);
    expect(isNoProgress(a, b).stuck).toBe(false);
  });

  it('调用数量不同视为有变化', () => {
    const a = signToolCalls([toolCall('f', '{}')]);
    const b = signToolCalls([toolCall('f', '{}'), toolCall('g', '{}')]);
    expect(isNoProgress(a, b).stuck).toBe(false);
  });

  it('参数键序不影响判等（稳定量化）', () => {
    const a = quantizeArguments('{"b":1,"a":2}', 5);
    const b = quantizeArguments('{"a":2,"b":1}', 5);
    expect(a).toBe(b);
  });

  it('无法解析的参数字符串退化为原文本，不猜结构', () => {
    expect(quantizeArguments('不是 json', 5)).toBe('不是 json');
  });

  it('编辑距离实现正确', () => {
    expect(levenshtein('abc', 'abc')).toBe(0);
    expect(levenshtein('abc', 'abd')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('kitten', 'sitting')).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// 循环：用假件驱动，零 API 调用
// ---------------------------------------------------------------------------

interface Harness {
  deps: LoopDeps;
  turns: ModelTurn[];
  appended: Array<{ role: string; toolCallId?: string }>;
  dispatched: string[];
  guardOutcomes: GuardOutcome[];
  contextBuilds: number;
  compactions: number;
}

function createHarness(options: {
  turns: ModelTurn[];
  guardOutcomes?: GuardOutcome[];
  verification?: VerificationOutcome;
  maxRounds?: number;
}): Harness {
  const state: Harness = {
    turns: options.turns,
    appended: [],
    dispatched: [],
    guardOutcomes: options.guardOutcomes ?? [],
    contextBuilds: 0,
    compactions: 0,
    deps: undefined as unknown as LoopDeps,
  };

  let turnIndex = 0;
  let guardIndex = 0;
  let clock = 0;

  state.deps = {
    budget: new AgentBudget({
      limits: {
        maxRounds: options.maxRounds ?? 3,
        maxTokens: 1_000_000,
        maxWallClockMs: 600_000,
      },
      now: () => (clock += 1),
    }),
    assembleContext: async () => {
      state.contextBuilds += 1;
      return { text: 'context', prefixHash: 'hash' };
    },
    callModel: async () => {
      const turn = state.turns[turnIndex];
      turnIndex += 1;
      if (!turn) throw new Error(`测试假件未提供第 ${turnIndex} 个 turn`);
      return turn;
    },
    runGuards: async () => state.guardOutcomes[guardIndex++] ?? { kind: 'allow' },
    dispatch: async (call) => {
      state.dispatched.push(call.function.name);
      return { callId: call.id, content: `{"ok":true,"tool":"${call.function.name}"}` };
    },
    append: async (message) => {
      state.appended.push({ role: message.role, toolCallId: message.toolCallId });
    },
    recordTurn: () => undefined,
    verify: options.verification ? async () => options.verification! : undefined,
    compactContext: async () => {
      state.compactions += 1;
    },
  };

  return state;
}

describe('runAgentLoop：编排与终止', () => {
  it('stop 即完成（无验证器）', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'stop', content: '已调整相机' }],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('completed');
    expect(result.message).toBe('已调整相机');
    expect(result.rounds).toBe(1);
  });

  it('工具调用 → dispatch → 结果成对回填 → 再决策', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components', '{}')] },
        { finishReason: 'stop', content: '组件已列出' },
      ],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('completed');
    expect(harness.dispatched).toEqual(['w3d.list_components']);
    // assistant 的 tool_call 与 tool 结果都必须落库，否则回放 400
    expect(harness.appended).toEqual([
      { role: 'assistant', toolCallId: undefined },
      { role: 'tool', toolCallId: 'call-w3d.list_components' },
    ]);
  });

  it('**同轮内多个工具调用只消耗一次轮次预算**', async () => {
    const harness = createHarness({
      turns: [
        {
          finishReason: 'tool_calls',
          content: null,
          toolCalls: [
            toolCall('w3d.list_components', '{}', 'a'),
            toolCall('data.list', '{}', 'b'),
            toolCall('meta.capture_viewport', '{}', 'c'),
          ],
        },
        { finishReason: 'stop', content: '好了' },
      ],
      maxRounds: 3,
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(harness.dispatched).toHaveLength(3);
    // 3 个工具调用 + 1 次收尾决策 = 2 轮，而不是 4 轮
    expect(result.rounds).toBe(2);
    expect(result.status).toBe('completed');
  });

  it('容量不足不消耗轮次，但连续超限后转人工（防止无限空转）', async () => {
    const harness = createHarness({
      turns: Array.from({ length: 6 }, () => ({
        finishReason: 'insufficient_system_resource',
        content: null,
      })),
      maxRounds: 3,
    });
    const result = await runAgentLoop(harness.deps, {
      hasVerifier: false,
      maxConsecutiveCapacityRetries: 3,
    });

    expect(result.status).toBe('escalated');
    expect(result.message).toContain('容量不足');
    // 轮次没有推进：容量类不消耗预算
    expect(result.rounds).toBe(0);
  });

  it('轮次预算耗尽转人工，并说明是哪一维', async () => {
    const harness = createHarness({
      // 每轮都调用工具，永不结束
      turns: Array.from({ length: 10 }, (_, index) => ({
        finishReason: 'tool_calls',
        content: null,
        toolCalls: [
          toolCall('w3d.update_camera', `{"x":${index * 100}}`, `call-${index}`),
        ],
      })),
      maxRounds: 2,
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('escalated');
    expect(result.message).toContain('2 轮');
  });

  it('无进展早停，并给出可回灌的诊断', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.update_camera', '{"x":100}', 'a')] },
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.update_camera', '{"x":102}', 'b')] },
      ],
      maxRounds: 5,
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('stalled');
    expect(result.hint).toContain('无进展');
  });

  it('护栏 deny → 转人工，且不 dispatch', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.remove_component', '{}')] },
      ],
      guardOutcomes: [{ kind: 'deny', code: 'AGENT_DESTRUCTIVE_EXECUTION_DISABLED', message: '删除被禁用' }],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('escalated');
    expect(result.message).toBe('删除被禁用');
    expect(result.hint).toBe('AGENT_DESTRUCTIVE_EXECUTION_DISABLED');
    expect(harness.dispatched).toEqual([]);
  });

  it('护栏 suspend（越界）→ 等审批', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.add_component', '{}')] }],
      guardOutcomes: [{ kind: 'suspend', reason: 'approval', message: '新增工具未批准' }],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('awaiting-approval');
    expect(harness.dispatched).toEqual([]);
  });

  it('护栏 suspend（客户端工具）→ 等回执', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.add_component', '{}')] }],
      guardOutcomes: [{ kind: 'suspend', reason: 'client-tool', message: '已下发' }],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });
    expect(result.status).toBe('awaiting-client');
  });

  it('护栏 clarify → 反问用户，不算失败', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.select_component', '{}')] }],
      guardOutcomes: [
        { kind: 'clarify', question: '「空调」匹配到 3 个实体，请指明具体是哪一个。', candidates: [] },
      ],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.status).toBe('needs-clarification');
    expect(result.question).toContain('请指明');
  });

  it('验证器 pass 才完成', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'stop', content: '调整完毕' }],
      verification: { verdict: 'pass', failed: [], ambiguous: [], passRatio: 1, describe: '通过' },
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: true });

    expect(result.status).toBe('completed');
    expect(result.verification?.verdict).toBe('pass');
  });

  it('验证器 fail 时回灌结论并进入下一轮（不额外空转）', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'stop', content: '第一次尝试' },
        { finishReason: 'stop', content: '第二次尝试' },
        { finishReason: 'stop', content: '第三次尝试' },
      ],
      verification: {
        verdict: 'fail',
        failed: [],
        ambiguous: [],
        passRatio: 0,
        describe: '未通过：pixel-diff-ratio=0.9',
      },
      maxRounds: 3,
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: true });

    // 三次都是 fail，轮次耗尽后转人工
    expect(result.status).toBe('escalated');
    expect(result.message).toContain('3 轮');
    expect(harness.contextBuilds).toBe(3);
  });

  it('验证器 ambiguous → 转人工（模型自评的出口由上层决定）', async () => {
    const harness = createHarness({
      turns: [{ finishReason: 'stop', content: '好了' }],
      verification: {
        verdict: 'ambiguous',
        failed: [],
        ambiguous: [],
        passRatio: 0.5,
        describe: '无法确定：pixel-diff-ratio=0.048',
      },
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: true });

    expect(result.status).toBe('escalated');
    expect(result.message).toContain('无法确定');
  });

  it('length → 压缩上下文后重试', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'length', content: '被截断了' },
        { finishReason: 'stop', content: '重试后完成' },
      ],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(harness.compactions).toBe(1);
    expect(result.status).toBe('completed');
  });

  it('单轮工具调用数超限即中止（防失控）', async () => {
    const harness = createHarness({
      turns: [
        {
          finishReason: 'tool_calls',
          content: null,
          toolCalls: Array.from({ length: 5 }, (_, index) =>
            toolCall('w3d.update_camera', `{"x":${index * 100}}`, `c-${index}`),
          ),
        },
      ],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false, maxToolCallsPerTurn: 3 });

    expect(result.status).toBe('escalated');
    expect(result.message).toContain('超过上限');
    expect(harness.dispatched).toEqual([]);
  });

  it('动作序列被完整记录，便于审计', async () => {
    const harness = createHarness({
      turns: [
        { finishReason: 'tool_calls', content: null, toolCalls: [toolCall('w3d.list_components', '{}')] },
        { finishReason: 'stop', content: '完成' },
      ],
    });
    const result = await runAgentLoop(harness.deps, { hasVerifier: false });

    expect(result.actions.map((action) => action.kind)).toEqual(['continue-tools', 'done']);
  });
});
