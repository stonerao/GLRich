import { SomMarkRegistry, renderMarkList, toPublicMarks } from './marks';
import {
  assessFreshness,
  computeStateHash,
  stableStringify,
  validateCaptureResult,
  type CaptureResult,
} from './capture';
import {
  canModelSelfAssess,
  comparePixelBuffers,
  evaluateMetric,
  evaluateMetrics,
  structuralAsserts,
  type VisualMetric,
} from './verifier';

describe('SomMarkRegistry：编号稳定与内部字段不外泄', () => {
  const entities = [
    { entityId: 'c-ac-02', label: 'A栋3层-空调-02', kind: 'component' },
    { entityId: 'c-ac-01', label: 'A栋3层-空调-01', kind: 'component' },
    { entityId: 'c-model', label: '园区主模型', kind: 'component' },
  ];

  it('编号按 entityId 稳定分配，与传入顺序无关', () => {
    const forward = new SomMarkRegistry().assign(entities);
    const backward = new SomMarkRegistry().assign([...entities].reverse());

    expect(forward.map((mark) => [mark.mark, mark.entityId])).toEqual(
      backward.map((mark) => [mark.mark, mark.entityId]),
    );
    // 按 entityId 字典序：c-ac-01=1, c-ac-02=2, c-model=3
    expect(forward[0]).toMatchObject({ mark: 1, entityId: 'c-ac-01' });
  });

  it('编号跨轮次稳定 —— 这是模型基于上一轮画面推理的前提', () => {
    const registry = new SomMarkRegistry();
    const first = registry.assign(entities);
    // 第二轮视口里少了一个实体
    const second = registry.assign(entities.slice(0, 2));

    for (const mark of second) {
      const before = first.find((entry) => entry.entityId === mark.entityId)!;
      expect(mark.mark).toBe(before.mark);
    }
  });

  it('新增实体从当前最大编号之后继续，不打乱既有编号', () => {
    const registry = new SomMarkRegistry();
    const first = registry.assign(entities);
    const second = registry.assign([
      ...entities,
      { entityId: 'c-new', label: '新设备', kind: 'component' },
    ]);

    for (const mark of first) {
      expect(second.find((entry) => entry.entityId === mark.entityId)!.mark).toBe(mark.mark);
    }
    expect(second.find((entry) => entry.entityId === 'c-new')!.mark).toBe(4);
  });

  it('公开视图不含 entityId 与 bbox（防注入诱导点名）', () => {
    const marks = new SomMarkRegistry().assign([
      { entityId: 'c-1', label: '设备一', kind: 'component', bbox: [0, 0, 10, 10] },
    ]);
    const publicMarks = toPublicMarks(marks);

    expect(publicMarks).toEqual([{ mark: 1, label: '设备一', kind: 'component' }]);
    expect(JSON.stringify(publicMarks)).not.toContain('c-1');
    expect(JSON.stringify(publicMarks)).not.toContain('bbox');
  });

  it('提示词里的标记清单只含编号、名称、类型（不含坐标）', () => {
    const marks = new SomMarkRegistry().assign([
      { entityId: 'c-1', label: '设备一', kind: 'component', bbox: [10, 20, 30, 40] },
    ]);
    const rendered = renderMarkList(marks);

    expect(rendered).toBe('[1] 设备一（component）');
    expect(rendered).not.toContain('10');
  });

  it('把模型的 mark 引用解析为实体 ID', () => {
    const registry = new SomMarkRegistry();
    registry.assign(entities);
    const resolved = registry.resolveReferences([2, 1]);

    expect(resolved.resolved).toEqual([
      { mark: 1, entityId: 'c-ac-01' },
      { mark: 2, entityId: 'c-ac-02' },
    ]);
  });

  it('未识别的编号单独报出，不静默丢弃（否则模型会以为指代生效）', () => {
    const registry = new SomMarkRegistry();
    registry.assign(entities);
    const resolved = registry.resolveReferences([1, 99]);

    expect(resolved.resolved).toHaveLength(1);
    expect(resolved.unknown).toEqual([99]);
  });

  it('非法编号（小数 / NaN）解析为 null', () => {
    const registry = new SomMarkRegistry();
    registry.assign(entities);
    expect(registry.resolveEntityId(1.5)).toBeNull();
    expect(registry.resolveEntityId(Number.NaN)).toBeNull();
  });
});

describe('capture：asOf 必返与事实/空间分离', () => {
  function validCapture(overrides: Partial<CaptureResult> = {}): CaptureResult {
    return {
      image: {
        dataUrl: 'data:image/png;base64,AA',
        mimeType: 'image/png',
        width: 1024,
        height: 1024,
        detail: 'low',
      },
      marks: [{ mark: 1, label: '设备一', kind: 'component' }],
      state: { selection: ['c-1'], revision: 12 },
      asOf: '2026-09-12T10:00:00.000Z',
      stateHash: 'abc123',
      ...overrides,
    };
  }

  it('合法结果通过校验', () => {
    expect(validateCaptureResult(validCapture())).toEqual({ ok: true, problems: [] });
  });

  it('缺 asOf 必须失败（否则模型会把陈旧数据当现状）', () => {
    const result = validateCaptureResult(validCapture({ asOf: undefined as never }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('asOf');
  });

  it('asOf 不是合法时间也失败', () => {
    const result = validateCaptureResult(validCapture({ asOf: '刚才' }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('合法的 ISO 时间');
  });

  it('图无任何引用时失败（拒绝静默丢图）', () => {
    const result = validateCaptureResult(
      validCapture({ image: { mimeType: 'image/png', width: 10, height: 10, detail: 'low' } }),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('拒绝静默丢弃');
  });

  it('缺结构化 state 时失败（数值事实只能来自 state）', () => {
    const result = validateCaptureResult(validCapture({ state: undefined as never }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('不能从画面读');
  });

  it('标记夹带内部字段时失败', () => {
    const result = validateCaptureResult(
      validCapture({
        marks: [{ mark: 1, label: '设备', kind: 'component', entityId: 'c-1' } as never],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('夹带内部字段');
  });

  it('状态指纹与对象键序无关（否则去重会失效）', () => {
    const a = computeStateHash({ revision: 12, selection: ['c-1'], nested: { z: 1, a: 2 } });
    const b = computeStateHash({ nested: { a: 2, z: 1 }, selection: ['c-1'], revision: 12 });
    expect(a).toBe(b);
  });

  it('状态内容变化时指纹必须变化', () => {
    expect(computeStateHash({ revision: 12 })).not.toBe(computeStateHash({ revision: 13 }));
  });

  it('稳定序列化忽略 undefined 字段但保留空值语义', () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(stableStringify({ a: null })).toBe('{"a":null}');
    expect(stableStringify([1, { b: 2, a: 1 }])).toBe('[1,{"a":1,"b":2}]');
  });

  it('新鲜度判定把"是否过旧"显式化，并给出可引用措辞', () => {
    const now = new Date('2026-09-12T10:00:00.000Z');
    const fresh = assessFreshness('2026-09-12T09:59:30.000Z', now, 60_000);
    expect(fresh.fresh).toBe(true);
    expect(fresh.describe).toContain('前观测');

    const stale = assessFreshness('2026-09-12T08:00:00.000Z', now, 60_000);
    expect(stale.fresh).toBe(false);
    // 滞后时必须提醒"引用时须说明这是历史值"，而不是静默按现状使用
    expect(stale.describe).toContain('历史值');
  });

  it('asOf 无法解析时判为不新鲜并说明原因', () => {
    const result = assessFreshness('不是时间', new Date(), 1000);
    expect(result.fresh).toBe(false);
    expect(result.ageMs).toBeNull();
    expect(result.describe).toContain('无法解析');
  });
});

describe('verifier：确定性判据决定终止，模型自评只在模糊时', () => {
  function metric(overrides: Partial<VisualMetric> = {}): VisualMetric {
    return { name: 'pixel-diff-ratio', value: 0.02, threshold: 0.05, comparator: 'lt', ...overrides };
  }

  it('全部达标判 pass', () => {
    const outcome = evaluateMetrics([metric(), metric({ name: 'missing-entities', value: 0, threshold: 0, comparator: 'lte' })]);
    expect(outcome.verdict).toBe('pass');
    expect(outcome.passRatio).toBe(1);
  });

  it('任一不达标即 fail（明确不达标优先于拿不准）', () => {
    const outcome = evaluateMetrics([
      // a 明确不达标
      metric({ name: 'a', value: 0.9 }),
      // b 通过比较但贴着阈值 → ambiguous
      // 注意：必须让比较**成立**才会走到模糊带判定；比较失败会直接判 fail
      metric({ name: 'b', value: 3, threshold: 3, comparator: 'lte', ambiguousBand: 0.1 }),
    ]);

    expect(outcome.verdict).toBe('fail');
    expect(outcome.failed.map((entry) => entry.name)).toEqual(['a']);
    expect(outcome.ambiguous.map((entry) => entry.name)).toEqual(['b']);
  });

  it('落在模糊带内判 ambiguous，而不是机械判 pass', () => {
    const outcome = evaluateMetrics([metric({ value: 0.048, threshold: 0.05, ambiguousBand: 0.1 })]);
    expect(outcome.verdict).toBe('ambiguous');
  });

  it('模糊带外判 pass', () => {
    expect(evaluateMetric(metric({ value: 0.01, threshold: 0.05, ambiguousBand: 0.1 }))).toBe('pass');
  });

  it('没有度量时判 ambiguous —— 无验收依据不能默认通过', () => {
    const outcome = evaluateMetrics([]);
    expect(outcome.verdict).toBe('ambiguous');
    expect(outcome.describe).toContain('需人工确认');
  });

  it('非法数值判 ambiguous 而不是 pass', () => {
    expect(evaluateMetric(metric({ value: Number.NaN }))).toBe('ambiguous');
  });

  it('**模型自评只在 ambiguous 时允许**（核心安全性质）', () => {
    expect(canModelSelfAssess('ambiguous')).toBe(true);
    // pass 不需要自评；fail 不允许，否则模型会说"差不多可以了"绕过验收
    expect(canModelSelfAssess('pass')).toBe(false);
    expect(canModelSelfAssess('fail')).toBe(false);
  });

  it('结论文本可直接回灌给模型作为反馈', () => {
    const outcome = evaluateMetrics([metric({ value: 0.9 })]);
    expect(outcome.describe).toContain('未通过');
    expect(outcome.describe).toContain('pixel-diff-ratio');
  });

  it('度量输出顺序确定（同输入同输出）', () => {
    const metrics = [
      metric({ name: 'z-metric', value: 0.9 }),
      metric({ name: 'a-metric', value: 0.9 }),
    ];
    const first = JSON.stringify(evaluateMetrics(metrics));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(JSON.stringify(evaluateMetrics(metrics))).toBe(first);
    }
  });

  it('像素差异比例：完全相同时为 0', () => {
    const buffer = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const result = comparePixelBuffers(buffer, new Uint8Array(buffer));
    expect(result.diffRatio).toBe(0);
    expect(result.changedPixels).toBe(0);
    expect(result.totalPixels).toBe(2);
  });

  it('像素差异比例：一个通道越界即计为变化', () => {
    const previous = new Uint8Array([10, 10, 10, 255, 20, 20, 20, 255]);
    const next = new Uint8Array([10, 10, 10, 255, 20, 99, 20, 255]);
    const result = comparePixelBuffers(previous, next);
    expect(result.changedPixels).toBe(1);
    expect(result.diffRatio).toBe(0.5);
  });

  it('像素容差可吸收抗锯齿等微小抖动', () => {
    const previous = new Uint8Array([10, 10, 10, 255]);
    const next = new Uint8Array([13, 10, 10, 255]);
    expect(comparePixelBuffers(previous, next).diffRatio).toBe(1);
    expect(comparePixelBuffers(previous, next, { channelTolerance: 5 }).diffRatio).toBe(0);
  });

  it('缓冲尺寸不一致时抛错并说明原因，不静默比较', () => {
    expect(() => comparePixelBuffers(new Uint8Array(4), new Uint8Array(8))).toThrow(/长度不一致/);
    expect(() => comparePixelBuffers(new Uint8Array(5), new Uint8Array(5))).toThrow(/RGBA/);
  });

  it('结构断言能补上像素差异的盲区（画面没变但实体被删）', () => {
    // 像素差异看不出问题（画面几乎一致），但实体数量断言会抓住
    const outcome = evaluateMetrics([
      { ...structuralAsserts.entityCount(7), value: 6 },
      { name: 'pixel-diff-ratio', value: 0.001, threshold: 0.05, comparator: 'lt' },
    ]);
    expect(outcome.verdict).toBe('fail');
    expect(outcome.failed.map((entry) => entry.name)).toEqual(['entity-count']);
  });

  it('结构断言的四个常用项形态正确', () => {
    expect(structuralAsserts.entityCount(7)).toEqual({
      name: 'entity-count',
      threshold: 7,
      comparator: 'eq',
    });
    expect(structuralAsserts.noMissingEntities(0).name).toBe('missing-entities');
    expect(structuralAsserts.bindingResolved(0).name).toBe('unresolved-bindings');
    expect(structuralAsserts.dataSeriesNonEmpty(0).name).toBe('empty-data-series');
  });
});
