import {
  collectTransactionTargets,
  runCrossTargetTransaction,
  type StepResult,
  type TransactionChannel,
  type TransactionStep,
  type TransactionTarget,
} from './cross-target-transaction';

const TARGETS: TransactionTarget[] = [
  { key: 'scene:proj-1', kind: '3d-scene', revision: 'r3d-1' },
  { key: 'page:home', kind: '2d-page', revision: 'r2d-1' },
  { key: 'data:access-9', kind: 'data-access', revision: 'rd-1' },
];

interface FakeChannelOptions {
  /** stepId → 结果；未列出的步骤默认成功。 */
  outcomes?: Record<string, Partial<StepResult>>;
  /** 补偿是否成功；未列出默认成功。 */
  compensationOk?: Record<string, boolean>;
  /** 覆盖读到的版本，用于预检失败场景。 */
  revisions?: Record<string, string | null>;
  throwOnExecute?: Record<string, boolean>;
}

function createChannel(options: FakeChannelOptions = {}) {
  const executed: string[] = [];
  const compensated: string[] = [];
  const revisionReads: string[] = [];

  const channel: TransactionChannel = {
    async execute(step): Promise<StepResult> {
      executed.push(step.id);
      if (options.throwOnExecute?.[step.id]) {
        // 通道实现有责任把异常转成结果；这里模拟"没转好"的违规实现
        throw new Error('通道抛出异常（违反契约）');
      }
      const override = options.outcomes?.[step.id] ?? {};
      return {
        stepId: step.id,
        ok: override.ok ?? true,
        confirmed: override.confirmed ?? true,
        errorCode: override.errorCode,
        errorMessage: override.errorMessage,
        revisionAfter: override.revisionAfter ?? 'next',
      };
    },
    async compensate(step): Promise<boolean> {
      compensated.push(step.id);
      return options.compensationOk?.[step.id] ?? true;
    },
    async readRevision(targetKey): Promise<string | null> {
      revisionReads.push(targetKey);
      if (options.revisions && targetKey in options.revisions) {
        return options.revisions[targetKey];
      }
      return TARGETS.find((target) => target.key === targetKey)?.revision ?? null;
    },
  };

  return { channel, executed, compensated, revisionReads };
}

function steps(...items: Array<Partial<TransactionStep> & { id: string; targetKey: string }>): TransactionStep[] {
  return items.map((item) => ({
    toolName: `tool.${item.id}`,
    compensation: { toolName: `undo.${item.id}`, args: {} },
    ...item,
  }));
}

describe('跨端事务：全部成功', () => {
  it('三步跨三个目标全部提交', async () => {
    const { channel, executed } = createChannel();
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'data:access-9' },
      ),
      channel,
    );

    expect(report.status).toBe('committed');
    expect(report.committed).toEqual(['s1', 's2', 's3']);
    expect(report.compensated).toEqual([]);
    expect(executed).toEqual(['s1', 's2', 's3']);
    expect(report.describe).toContain('全部提交');
  });
});

describe('跨端事务：版本预检（零写入挡下冲突）', () => {
  it('任一目标版本不符则整体放弃，且不执行任何写入', async () => {
    const { channel, executed } = createChannel({
      revisions: { 'page:home': 'r2d-999' },
    });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
      ),
      channel,
    );

    expect(report.status).toBe('rolled-back');
    expect(report.committed).toEqual([]);
    // 关键：预检阶段就挡下，零写入
    expect(executed).toEqual([]);
    expect(report.describe).toContain('未执行任何写入');
    expect(report.describe).toContain('r2d-1');
  });

  it('目标不存在时报出并放弃', async () => {
    const { channel } = createChannel({ revisions: { 'page:home': null } });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps({ id: 's1', targetKey: 'page:home' }),
      channel,
    );

    expect(report.status).toBe('rolled-back');
    expect(report.describe).toContain('目标不存在');
  });

  it('可关闭预检（用于已知目标较新的场景）', async () => {
    const { channel, revisionReads } = createChannel({ revisions: { 'page:home': 'r2d-999' } });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps({ id: 's1', targetKey: 'page:home' }),
      channel,
      { preflight: false },
    );

    expect(report.status).toBe('committed');
    expect(revisionReads).toEqual([]);
  });
});

describe('跨端事务：失败补偿', () => {
  it('中途失败且全部可回滚 → rolled-back，逆序补偿', async () => {
    const { channel, compensated } = createChannel({
      outcomes: { s3: { ok: false, errorCode: 'AGENT_STEP_FAILED', errorMessage: '数据接入创建失败' } },
    });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'data:access-9' },
      ),
      channel,
    );

    expect(report.status).toBe('rolled-back');
    expect(report.committed).toEqual([]);
    // 逆序：先补偿 s2 再补偿 s1
    expect(compensated).toEqual(['s2', 's1']);
    expect(report.failed?.stepId).toBe('s3');
    expect(report.describe).toContain('已回滚 2 步');
  });

  it('**存在不可回滚的已提交步骤 → partially-committed，并点名是哪些**', async () => {
    const { channel } = createChannel({
      outcomes: { s3: { ok: false, errorMessage: '大屏保存失败' } },
    });
    const report = await runCrossTargetTransaction(
      TARGETS,
      [
        // s1 声明了补偿
        { id: 's1', targetKey: 'scene:proj-1', toolName: 'w3d.add_component', compensation: { toolName: 'w3d.remove_component', args: {} } },
        // s2 没有补偿 —— 3D 场景已改但撤不回来
        { id: 's2', targetKey: 'scene:proj-1', toolName: 'w3d.update_camera' },
        { id: 's3', targetKey: 'page:home', toolName: 'chart.add_component', compensation: { toolName: 'chart.remove_component', args: {} } },
      ],
      channel,
    );

    expect(report.status).toBe('partially-committed');
    expect(report.committed).toEqual(['s2']);
    expect(report.compensated).toEqual(['s1']);
    expect(report.uncertain).toEqual([]);
    // 必须明确说出"已提交且无法回滚"，而不是笼统报失败
    expect(report.describe).toContain('已提交且无法回滚');
    expect(report.describe).toContain('s2');
    expect(report.describe).toContain('人工核对');
  });

  it('写回执不确定 → uncertain，不当作成功也不当作失败', async () => {
    const { channel, compensated } = createChannel({
      outcomes: { s2: { ok: false, confirmed: false } },
    });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'data:access-9' },
      ),
      channel,
    );

    expect(report.status).toBe('uncertain');
    expect(report.uncertain).toEqual(['s2']);
    expect(report.failed?.code).toBe('AGENT_WRITE_OUTCOME_UNCERTAIN');
    // 不确定的步骤不参与补偿（可能已提交，撤销它有风险）
    expect(compensated).toEqual(['s1']);
    expect(report.describe).toContain('请刷新核对');
  });

  it('补偿本身失败 → uncertain，绝不假装已回滚', async () => {
    const { channel } = createChannel({
      outcomes: { s3: { ok: false, errorMessage: '失败' } },
      compensationOk: { s1: false },
    });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'data:access-9' },
      ),
      channel,
    );

    expect(report.status).toBe('uncertain');
    expect(report.compensated).toEqual(['s2']);
    expect(report.uncertain).toContain('s1');
    expect(report.describe).toContain('可能已提交也可能未提交');
  });

  it('失败后不再执行后续步骤', async () => {
    const { channel, executed } = createChannel({
      outcomes: { s2: { ok: false } },
    });
    await runCrossTargetTransaction(
      TARGETS,
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'data:access-9' },
      ),
      channel,
    );

    expect(executed).toEqual(['s1', 's2']);
  });

  it('第一步就失败 → rolled-back 且无需补偿', async () => {
    const { channel, compensated } = createChannel({ outcomes: { s1: { ok: false } } });
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps({ id: 's1', targetKey: 'scene:proj-1' }),
      channel,
    );

    expect(report.status).toBe('rolled-back');
    expect(compensated).toEqual([]);
  });

  it('声明了不存在的目标时零写入并明确报出', async () => {
    const { channel, executed } = createChannel();
    const report = await runCrossTargetTransaction(
      TARGETS,
      steps({ id: 's1', targetKey: 'scene:缺失' }),
      channel,
    );

    expect(report.status).toBe('rolled-back');
    expect(executed).toEqual([]);
    expect(report.describe).toContain('不存在的目标');
  });
});

describe('跨端事务：目标推导', () => {
  it('从步骤推导目标集合，不遗漏任何被作用的目标', () => {
    const result = collectTransactionTargets(
      steps(
        { id: 's1', targetKey: 'scene:proj-1' },
        { id: 's2', targetKey: 'page:home' },
        { id: 's3', targetKey: 'scene:proj-1' },
      ),
      (key) => TARGETS.find((target) => target.key === key) ?? null,
    );

    expect(result.targets.map((target) => target.key)).toEqual(['page:home', 'scene:proj-1']);
    expect(result.unresolved).toEqual([]);
  });

  it('无法解析的目标被单独报出（漏一个就少一次预检）', () => {
    const result = collectTransactionTargets(
      steps({ id: 's1', targetKey: 'scene:不存在' }),
      () => null,
    );

    expect(result.unresolved).toEqual(['scene:不存在']);
  });
});
