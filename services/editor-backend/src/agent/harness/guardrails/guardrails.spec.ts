import {
  applyRiskPolicy,
  decideReplan,
  describeViolation,
  expandEnvelope,
  narrowEnvelope,
  type CapabilityEnvelope,
  type RiskPolicyInput,
} from './envelope';
import {
  GUARD_ORDER,
  GuardChainError,
  createBudgetGuard,
  createRiskPolicyGuard,
  missingGuards,
  resolveGuardOrder,
  runGuardChain,
  type Guard,
  type GuardName,
  type GuardOutcome,
} from './chain';
import { createWriteSnapshotGuard, ensureWriteSnapshot } from './write-snapshot';

function envelope(partial: Partial<CapabilityEnvelope> = {}): CapabilityEnvelope {
  return {
    tools: ['w3d.add_component', 'w3d.list_components'],
    maxRisk: 'WRITE',
    targets: ['c-ac-01'],
    maxTokens: 100_000,
    ...partial,
  };
}

/** 造一个返回固定结果的护栏。 */
function guard(name: GuardName, outcome: GuardOutcome = { kind: 'allow' }): Guard {
  return { name, run: () => outcome };
}

describe('能力包络：收窄免审批，扩权必审批', () => {
  it('收窄或等价时自动继续', () => {
    const approved = envelope();
    expect(decideReplan(approved, envelope()).kind).toBe('continue');
    expect(
      decideReplan(approved, envelope({ tools: ['w3d.list_components'], maxRisk: 'READ' })).kind,
    ).toBe('continue');
  });

  it('新增工具必须重新审批', () => {
    const decision = decideReplan(envelope(), envelope({ tools: ['w3d.add_component', 'w3d.remove_component'] }));
    expect(decision.kind).toBe('require-approval');
    if (decision.kind !== 'require-approval') return;
    expect(decision.violations).toContainEqual({ type: 'tool', tool: 'w3d.remove_component' });
  });

  it('风险等级上升必须重新审批', () => {
    const decision = decideReplan(envelope({ maxRisk: 'READ' }), envelope({ maxRisk: 'WRITE' }));
    expect(decision.kind).toBe('require-approval');
    if (decision.kind !== 'require-approval') return;
    expect(decision.violations).toContainEqual({ type: 'risk', risk: 'WRITE', allowed: 'READ' });
  });

  it('作用到新资源必须重新审批', () => {
    const decision = decideReplan(envelope(), envelope({ targets: ['c-ac-01', 'c-ac-02'] }));
    expect(decision.kind).toBe('require-approval');
    if (decision.kind !== 'require-approval') return;
    expect(decision.violations).toContainEqual({ type: 'target', target: 'c-ac-02' });
  });

  it('预算扩张必须重新审批', () => {
    const decision = decideReplan(envelope(), envelope({ maxTokens: 200_000 }));
    expect(decision.kind).toBe('require-approval');
    if (decision.kind !== 'require-approval') return;
    expect(decision.violations).toContainEqual({ type: 'budget', tokens: 200_000, allowed: 100_000 });
  });

  it('违规项排序确定（同输入同输出）', () => {
    const approved = envelope({ maxRisk: 'READ', targets: ['a'] });
    const next = envelope({
      tools: ['z', 'a-tool'],
      maxRisk: 'WRITE',
      targets: ['a', 'x', 'b'],
      maxTokens: 999_999,
    });

    const first = JSON.stringify(decideReplan(approved, next));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(JSON.stringify(decideReplan(approved, next))).toBe(first);
    }
  });

  it('违规项有可读描述，UI 能直接展示"多了哪项能力"', () => {
    const decision = decideReplan(envelope({ maxRisk: 'READ' }), envelope({ maxRisk: 'WRITE' }));
    if (decision.kind !== 'require-approval') return;
    expect(decision.violations.map(describeViolation).join(' ')).toContain('风险等级升到 WRITE');
  });

  it('批准后扩张到并集，保持单调', () => {
    const expanded = expandEnvelope(
      envelope({ maxRisk: 'READ' }),
      envelope({ tools: ['w3d.remove_component'], maxRisk: 'WRITE', targets: ['c-ac-02'], maxTokens: 200_000 }),
    );
    expect(expanded.tools).toContain('w3d.remove_component');
    expect(expanded.maxRisk).toBe('WRITE');
    expect(expanded.maxTokens).toBe(200_000);
  });

  it('收窄到实际用到的最小权限（最小权限原则）', () => {
    const narrowed = narrowEnvelope(
      envelope(),
      envelope({ tools: ['w3d.list_components'], maxRisk: 'READ', targets: [], maxTokens: 10 }),
    );
    expect(narrowed.tools).toEqual(['w3d.list_components']);
    expect(narrowed.maxRisk).toBe('READ');
    expect(narrowed.targets).toEqual([]);
  });

  it('收窄不能引入未批准的项（越权构造被过滤）', () => {
    const narrowed = narrowEnvelope(envelope(), envelope({ tools: ['evil.tool'], targets: ['secret'] }));
    expect(narrowed.tools).toEqual([]);
    expect(narrowed.targets).toEqual([]);
  });
});

describe('绝对风险策略：审批不能绕过', () => {
  const base: RiskPolicyInput = {
    toolName: 'w3d.add_component',
    risk: 'WRITE',
    target: 'client',
    requiresConfirmation: true,
    approved: false,
  };

  it('DESTRUCTIVE 硬拒绝 —— 即使已获得人工确认', () => {
    const decision = applyRiskPolicy({ ...base, toolName: 'w3d.remove_component', risk: 'DESTRUCTIVE', approved: true });
    expect(decision.kind).toBe('deny');
    if (decision.kind !== 'deny') return;
    expect(decision.code).toBe('AGENT_DESTRUCTIVE_EXECUTION_DISABLED');
    expect(decision.message).toContain('人工确认也不能放行');
  });

  it('WRITE 一律要求确认（无论工具是否自己声明）', () => {
    const decision = applyRiskPolicy({ ...base, requiresConfirmation: false });
    expect(decision.kind).toBe('ok');
    if (decision.kind !== 'ok') return;
    expect(decision.requiresConfirmation).toBe(true);
  });

  it('READ 不要求确认', () => {
    const decision = applyRiskPolicy({ ...base, risk: 'READ', requiresConfirmation: false });
    expect(decision.kind).toBe('ok');
    if (decision.kind !== 'ok') return;
    expect(decision.requiresConfirmation).toBe(false);
  });

  it('服务端生成型工具不允许下发到编辑器', () => {
    const decision = applyRiskPolicy({ ...base, serverGeneratedOnly: true, target: 'client' });
    expect(decision.kind).toBe('deny');
    if (decision.kind !== 'deny') return;
    expect(decision.code).toBe('AGENT_TOOL_TARGET_MISMATCH');
  });

  it('审批标记不影响 DESTRUCTIVE 判定（这是"绝对约束"的含义）', () => {
    for (const approved of [true, false]) {
      expect(applyRiskPolicy({ ...base, risk: 'DESTRUCTIVE', approved }).kind).toBe('deny');
    }
  });
});

describe('责任链：顺序即契约', () => {
  it('无论传入顺序如何，执行顺序都按 GUARD_ORDER', async () => {
    const shuffled: Guard[] = [
      guard('budget'),
      guard('risk-policy'),
      guard('wire-schema'),
      guard('envelope'),
    ];
    const result = await runGuardChain(shuffled);
    expect(result.executed).toEqual(['wire-schema', 'envelope', 'risk-policy', 'budget']);
    expect(result.stoppedAt).toBeNull();
  });

  it('执行顺序始终是 GUARD_ORDER 的子序列（不会越序）', async () => {
    const all: Guard[] = [...GUARD_ORDER].reverse().map((name) => guard(name));
    const result = await runGuardChain(all);
    expect(result.executed).toEqual([...GUARD_ORDER]);
  });

  it('未登记的护栏名直接失败（防止顺序无定义）', async () => {
    const evil = { name: 'bypass' as GuardName, run: () => ({ kind: 'allow' as const }) };
    await expect(runGuardChain([guard('wire-schema'), evil])).rejects.toThrow(GuardChainError);
  });

  it('重复注册护栏直接失败', async () => {
    await expect(
      runGuardChain([guard('envelope'), guard('envelope')]),
    ).rejects.toThrow(/重复注册/);
  });

  it('空链直接失败 —— 不允许无检查地执行', async () => {
    await expect(runGuardChain([])).rejects.toThrow(/护栏链为空/);
  });

  it('首个非 allow 结果中止后续步骤（后续前提不成立）', async () => {
    const result = await runGuardChain([
      guard('wire-schema', { kind: 'replan', hint: '参数结构非法', attemptsLeft: 1 }),
      guard('envelope'),
      guard('risk-policy'),
    ]);
    expect(result.stoppedAt).toBe('wire-schema');
    expect(result.executed).toEqual(['wire-schema']);
    expect(result.outcome.kind).toBe('replan');
  });

  it('DESTRUCTIVE 在链中被拒（经真实风险策略护栏，已确认也拦）', async () => {
    const result = await runGuardChain([
      guard('wire-schema'),
      guard('envelope'),
      createRiskPolicyGuard(() => ({
        toolName: 'w3d.remove_component',
        risk: 'DESTRUCTIVE',
        target: 'client',
        requiresConfirmation: true,
        approved: true,
      })),
    ]);

    expect(result.outcome.kind).toBe('deny');
    if (result.outcome.kind !== 'deny') return;
    expect(result.outcome.code).toBe('AGENT_DESTRUCTIVE_EXECUTION_DISABLED');
    expect(result.stoppedAt).toBe('risk-policy');
  });

  it('预算耗尽转人工，并说明是哪一维', async () => {
    const result = await runGuardChain([
      createBudgetGuard(() => ({ exhausted: true, describe: () => '已用完 3 轮行动预算' })),
    ]);
    expect(result.outcome.kind).toBe('escalate');
    if (result.outcome.kind !== 'escalate') return;
    expect(result.outcome.message).toContain('3 轮');
  });

  it('指代不唯一是 clarify 而非 deny（不算错误，也不消耗预算）', async () => {
    const result = await runGuardChain([
      guard('wire-schema'),
      guard('reference-resolve', {
        kind: 'clarify',
        question: '「空调」匹配到 3 个实体，请指明具体是哪一个。',
        candidates: [{ id: 'a' }, { id: 'b' }],
      }),
    ]);
    expect(result.outcome.kind).toBe('clarify');
    expect(result.stoppedAt).toBe('reference-resolve');
  });

  it('missingGuards 能报出链路缺口，供启动自检', () => {
    expect(missingGuards([guard('wire-schema')])).toEqual([
      'reference-resolve',
      'domain-schema',
      'envelope',
      'risk-policy',
      'write-snapshot',
      'budget',
    ]);
    expect(missingGuards([...GUARD_ORDER].map((name) => guard(name)))).toEqual([]);
  });

  it('GUARD_ORDER 的次序把风险策略放在包络之后（该次序承载语义）', () => {
    expect(GUARD_ORDER.indexOf('envelope')).toBeLessThan(GUARD_ORDER.indexOf('risk-policy'));
    expect(GUARD_ORDER.indexOf('reference-resolve')).toBeLessThan(GUARD_ORDER.indexOf('domain-schema'));
    expect(GUARD_ORDER.indexOf('write-snapshot')).toBeLessThan(GUARD_ORDER.indexOf('budget'));
  });
});

describe('写前快照护栏：版本冲突必须重新规划', () => {
  const writeCall = {
    id: 'c1',
    type: 'function' as const,
    function: { name: 'w3d.add_component', arguments: '{}' },
  };
  const readCall = {
    id: 'c2',
    type: 'function' as const,
    function: { name: 'w3d.list_components', arguments: '{}' },
  };

  it('只读调用不建立快照', async () => {
    let called = false;
    const outcome = await ensureWriteSnapshot(readCall, {
      needsSnapshot: () => false,
      ensure: async () => {
        called = true;
      },
    });

    expect(outcome.kind).toBe('allow');
    expect(called).toBe(false);
  });

  it('写调用建立快照后放行', async () => {
    let called = false;
    const outcome = await ensureWriteSnapshot(writeCall, {
      needsSnapshot: () => true,
      ensure: async () => {
        called = true;
      },
    });

    expect(outcome.kind).toBe('allow');
    expect(called).toBe(true);
  });

  it('**版本冲突是 deny 而不是 suspend（重试同一计划没有意义）**', async () => {
    const outcome = await ensureWriteSnapshot(writeCall, {
      needsSnapshot: () => true,
      ensure: async () => {
        throw Object.assign(new Error('项目已被其他操作修改'), {
          getResponse: () => ({
            code: 'AGENT_TARGET_REVISION_CHANGED',
            message: '项目已被其他操作修改，请重新生成 Agent 计划',
          }),
        });
      },
    });

    expect(outcome.kind).toBe('deny');
    if (outcome.kind !== 'deny') return;
    expect(outcome.code).toBe('AGENT_TARGET_REVISION_CHANGED');
    expect(outcome.message).toContain('必须重新规划');
  });

  it('快照过大等其它失败也 deny，并带出可提示的错误码', async () => {
    const outcome = await ensureWriteSnapshot(writeCall, {
      needsSnapshot: () => true,
      ensure: async () => {
        throw Object.assign(new Error('页面数据过大'), { code: 'AGENT_SNAPSHOT_TOO_LARGE' });
      },
    });

    expect(outcome.kind).toBe('deny');
    if (outcome.kind !== 'deny') return;
    expect(outcome.code).toBe('AGENT_SNAPSHOT_TOO_LARGE');
  });

  it('无法识别的错误也 deny，不静默放行', async () => {
    const outcome = await ensureWriteSnapshot(writeCall, {
      needsSnapshot: () => true,
      ensure: async () => {
        throw new Error('数据库连接断开');
      },
    });

    expect(outcome.kind).toBe('deny');
    if (outcome.kind !== 'deny') return;
    expect(outcome.code).toBe('AGENT_SNAPSHOT_FAILED');
    expect(outcome.message).toContain('数据库连接断开');
  });

  it('作为链节点时从上下文取当前调用', async () => {
    const guard = createWriteSnapshotGuard({
      needsSnapshot: (call) => call.function.name.startsWith('w3d.add_'),
      ensure: async () => undefined,
    });

    // 计划阶段没有调用 → 放行
    expect((await guard.run({})).kind).toBe('allow');
    // 有写调用 → 建立快照后放行
    expect((await guard.run({ call: writeCall })).kind).toBe('allow');
  });

  it('链节点能识别冲突并中止链', async () => {
    const guard = createWriteSnapshotGuard({
      needsSnapshot: () => true,
      ensure: async () => {
        throw Object.assign(new Error('冲突'), { code: 'AGENT_TARGET_REVISION_CHANGED' });
      },
    });

    const result = await runGuardChain([guard], { call: writeCall });
    expect(result.outcome.kind).toBe('deny');
    expect(result.stoppedAt).toBe('write-snapshot');
  });
});
