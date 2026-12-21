import {
  compileDashboardDraft,
  dashboardTwinRegions,
  type DashboardDraftTarget,
} from './dashboard-layout-compiler';
import {
  buildFallbackSemanticPlan,
  buildSemanticPlanningPrompt,
  extractEntityLabel,
  normalizeSemanticPlan,
  finalizeSemanticPlan,
  resolveDensity,
  resolveVisualPreset,
} from './dashboard-semantic-plan';
import {
  DASHBOARD_CAPABILITIES,
  DASHBOARD_INTENT_PATTERN,
  W3D_EDITOR_COMPONENT_TYPE,
} from './dashboard-capabilities';
import { resolveSpacing } from './dashboard-theme';
import {
  computeReportingPeriod,
  reportingDayTicks,
  reportingDayLabels,
  resolveReportingPeriod,
  resolveReportingTimeZone,
} from './dashboard-period';
import { designSignature } from './design/proposals';

describe('第三批围栏与工艺页面的受控编译', () => {
  it.each([
    ['生成电子围栏观测工作台', 'GeofencePanel', false],
    ['生成工艺流程监控页面', 'ProcessDiagram', false],
    ['生成园区三维电子围栏驾驶舱', 'GeofencePanel', true],
    ['生成工艺设备数字孪生驾驶舱', 'ProcessDiagram', true],
  ] as const)('%s 保留必需模块、实际几何及净空', (userInput, componentType, spatial) => {
    for (const width of spatial ? [1920, 2560, 3200] : [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 }, semantic = buildFallbackSemanticPlan(userInput, canvas);
        expect(semantic.layout).toBe(spatial ? 'digital-twin' : 'standard');
        const env = compileDashboardDraft({ semantic, target: { ...target, canvas }, userInput, source: 'fallback', designVariant: variant });
        expect(env.draft.warnings).toEqual([]);
        const flatten = (items: typeof env.draft.components): typeof env.draft.components => items.flatMap(item => [item, ...flatten(item.children || [])]);
        const all = flatten(env.draft.components);
        expect(all.map(item => item.componentType)).toEqual(expect.arrayContaining([componentType, 'EntityTree', 'TablesBasic']));
        expect(all.some(item => item.componentType === 'InputsDate')).toBe(false);
        expect(all.filter(item => item.componentType === 'InputsSelect').map(item => item.option.filterField)).toEqual(['entity']);
        expect(all.find(item => item.componentType === 'InputsSelect')!.option.filterScope).toBe(all.find(item => item.componentType === componentType)!.option.filterScope);
        all.filter(item => item.componentType === 'ScreenSectionCard').forEach(panel => {
          expect(panel.name).toBe(`${panel.option.title}（区块）`);
          expect(all.filter(item => item.name === panel.name)).toHaveLength(1);
        });
        if (spatial) expect(env.draft.components[0].componentType).toBe('W3DEditor');
        for (const item of env.draft.components) {
          expect(item.attr.x).toBeGreaterThanOrEqual(0); expect(item.attr.y).toBeGreaterThanOrEqual(0);
          expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(width); expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(1080);
        }
        const primary = all.find(item => item.componentType === componentType)!;
        expect(primary.option.dataset).toBeNull(); expect(primary.option.dataMode).toBe('pending');
        if (componentType === 'ProcessDiagram') expect(primary.option.graph).toMatchObject({ nodes: [], edges: [] });
        if (componentType === 'GeofencePanel') expect(primary.option.currentFence).toBeNull();
        signatures.add(designSignature(env));
      }
      expect(signatures.size).toBe(3);
    }
  });
});

describe('明确统计周期、浅色 BI 与标准密度', () => {
  const request =
    '生成二维经营数据总览，统计默认周期为2024年3月，浅色 BI 和标准密度，三套方案';
  const walk = (
    items: ReturnType<typeof compileDashboardDraft>['draft']['components'],
  ): ReturnType<typeof compileDashboardDraft>['draft']['components'] =>
    items.flatMap((item) => [item, ...walk(item.children || [])]);
  it('用户明确条件覆盖模型的固定当前月／默认风格，待接入只设置日期条件', () => {
    const raw = normalizeSemanticPlan({
      title: '经营数据总览',
      archetype: 'business-overview',
      period: { kind: 'calendar-month', year: 9999, month: 12 },
      timeZone: 'UTC',
      density: 'comfortable',
      visualPreset: 'command-teal',
      modules: [{ kind: 'title' }],
    })!;
    expect(raw.period).toBe('month-to-date');
    expect(raw.timeZone).toBeUndefined();
    const plan = finalizeSemanticPlan(request, raw, target.canvas);
    expect(plan.period).toEqual({
      kind: 'calendar-month',
      year: 2024,
      month: 3,
    });
    expect(plan.visualPreset).toBe('bi-light');
    expect(plan.density).toBe('balanced');
    const envelope = compileDashboardDraft({
        semantic: plan,
        target,
        source: 'ai',
        now: new Date('2026-10-24T04:00Z'),
        userInput: request,
      }),
      nodes = walk(envelope.draft.components),
      date = nodes.find((item) => item.componentType === 'InputsDate')!;
    expect(envelope.draft.period).toMatchObject({
      label: '2024-03-01 ~ 2024-03-31',
      start: '2024-02-29T16:00:00.000Z',
      end: '2024-03-31T15:59:59.999Z',
      dayCount: 31,
      timeZone: 'Asia/Shanghai',
      explicit: true,
    });
    expect(envelope.draft.design).toMatchObject({
      visualPreset: 'bi-light',
      density: 'balanced',
    });
    expect(envelope.draft.background).toBe('#f3f6fa');
    expect(date.option).toMatchObject({
      rangeMode: 'calendar',
      themePreset: 'bi-light',
      rangePreset: 'custom',
      timeZone: 'Asia/Shanghai',
      dataset: [
        Date.parse(envelope.draft.period.start),
        Date.parse(envelope.draft.period.end),
      ],
    });
    expect(
      nodes.find((item) => item.componentType === 'IndicatorCard')?.option
        .dataset,
    ).toBeNull();
    expect(
      nodes.find((item) => item.componentType === 'ScreenSectionCard')?.option,
    ).toMatchObject({
      themePreset: 'businessLight',
      showIcon: false,
      showCorners: false,
    });
    expect(
      nodes.find((item) => item.componentType === 'ScreenMainTitle')?.option,
    ).toMatchObject({ titleColor: '#172b44', showTitleUnderline: false });
    expect(
      nodes.find((item) => item.componentType === 'ScreenTopInfoBar')?.option
        .background,
    ).toBe('#ffffff');
    expect(
      envelope.draft.warnings.filter((item) =>
        /空间不足|已略过|拥挤/.test(item),
      ),
    ).toEqual([]);
  });
  it.each(['overview', 'analysis', 'operations'] as const)(
    '标准密度的 %s 经营方案保留完整模块且不产生空间告警',
    (variant) => {
      const envelope = compileDashboardDraft({
        semantic: buildFallbackSemanticPlan(request),
        target,
        source: 'fallback',
        userInput: request,
        designVariant: variant,
        now: new Date('2026-10-24T04:00Z'),
      });
      const types = walk(envelope.draft.components).map(
        (item) => item.componentType,
      );
      expect(types).toEqual(
        expect.arrayContaining([
          'InputsDate',
          'IndicatorCard',
          'BulletChart',
          'LineCommon',
          'TablesBasic',
        ]),
      );
      expect(
        envelope.draft.warnings.filter((item) =>
          /空间不足|已略过|拥挤/.test(item),
        ),
      ).toEqual([]);
    },
  );
  it.each([
    ['深蓝工业，改成浅色 BI', 'bi-light'],
    ['不要浅色，使用黑青绿', 'command-teal'],
    ['浅色 BI，改成深蓝', 'industrial-blue'],
  ])('配色按最后一项明确正向要求解析：%s', (text, preset) => {
    expect(resolveVisualPreset(text, 'industrial-blue')).toBe(preset);
  });
  it.each([
    ['紧凑，改为标准密度', 'balanced'],
    ['标准大屏 1920×1080', 'dense'],
    ['标准密度，改为宽松', 'comfortable'],
    ['standard density', 'balanced'],
  ])('密度只识别明确密度而不是画布标准：%s', (text, density) => {
    expect(resolveDensity(text, 'dense')).toBe(density);
  });
  it.each([
    ['America/New_York', '2024-03-10T12:00Z', 23],
    ['America/New_York', '2024-11-03T12:00Z', 25],
    ['Europe/London', '2024-03-31T12:00Z', 23],
  ])('%s 的自然日采用真实 %s 边界', (zone, now, hours) => {
    const period = computeReportingPeriod('today', new Date(now), zone, true);
    expect(Date.parse(period.end) - Date.parse(period.start) + 1).toBe(
      Number(hours) * 3600000,
    );
  });
  it('月份日期序列跨夏令时、跨年和闰月正确，标签与时间戳同源', () => {
    const period = computeReportingPeriod(
        { kind: 'calendar-month', year: 2024, month: 3 },
        new Date(),
        'America/New_York',
        true,
      ),
      ticks = reportingDayTicks(period, 31);
    expect(ticks[10] - ticks[9]).toBe(23 * 3600000);
    expect(reportingDayLabels(period)[10]).toBe('03-11');
    const feb = computeReportingPeriod(
      { kind: 'calendar-month', year: 2024, month: 2 },
      new Date(),
      'UTC',
    );
    expect(feb.dayCount).toBe(29);
    expect(feb.label).toBe('2024-02-01 ~ 2024-02-29');
    const january = computeReportingPeriod(
      { kind: 'calendar-month', year: 2024, month: 1 },
      new Date(),
      'Asia/Tokyo',
    );
    expect(january.start).toBe('2023-12-31T15:00:00.000Z');
  });
  it.each([
    ['今天', 'today', 1],
    ['昨天', 'yesterday', 1],
    ['本周', 'this-week', 7],
    ['上周', 'last-week', 7],
    ['本月', 'this-month', 31],
    ['上月', 'last-month', 29],
    ['近7个自然日', 'last-7-days', 7],
    ['近30天', 'last-30-days', 30],
  ])('具名周期 %s 与自然日序列一致', (text, reference, count) => {
    const resolved = resolveReportingPeriod(text);
    expect(resolved.reference).toBe(reference);
    expect(resolved.explicit).toBe(true);
    const period = computeReportingPeriod(
      resolved.reference,
      new Date('2024-03-11T12:00Z'),
      'America/New_York',
    );
    expect(period.dayCount).toBe(count);
    expect(reportingDayLabels(period)).toHaveLength(Number(count));
  });
  it('缺省维持本月至今且不新增强制日期筛选，续改可保留已确认周期与时区', () => {
    const defaultRef = resolveReportingPeriod('设备运行看板');
    expect(defaultRef).toEqual({ reference: 'month-to-date', explicit: false });
    const previous = { kind: 'calendar-month' as const, year: 2024, month: 3 };
    expect(resolveReportingPeriod('只修改颜色', previous, true)).toEqual({
      reference: previous,
      explicit: true,
    });
    expect(
      resolveReportingTimeZone('纽约时区，改为 UTC', 'Asia/Shanghai'),
    ).toBe('UTC');
    const period = computeReportingPeriod(
      'month-to-date',
      new Date('2026-10-23T23:30Z'),
      'Asia/Shanghai',
    );
    expect(period.label).toBe('2026-10-01 ~ 2026-10-24');
  });
  it('不把完整日期截成整月；非法或歧义月份明确拒绝', () => {
    expect(resolveReportingPeriod('2024-03-10 的告警').explicit).toBe(false);
    expect(resolveReportingPeriod('2024年3月10日的告警').explicit).toBe(false);
    expect(() => resolveReportingPeriod('统计2024年13月')).toThrow(/月份无效/);
    expect(() => resolveReportingPeriod('统计2024年3月和2024年4月')).toThrow(
      /多个统计月份/,
    );
    expect(
      resolveReportingPeriod('原来2024年3月，改为2024年4月').reference,
    ).toEqual({ kind: 'calendar-month', year: 2024, month: 4 });
  });
});

const target: DashboardDraftTarget = {
  projectId: 'p1',
  pageUid: 'pg1',
  baseProjectRevision: 3,
  pageEmpty: true,
  baseContentHash: '',
  canvas: { width: 1920, height: 1080 },
};

describe('滚动告警的三候选版式', () => {
  it.each([1000, 1920, 3200])(
    '%i 宽保留滚动列表、事件详情与定位，无正文裁剪',
    (width) => {
      const input = '生成二维滚动告警监控页面',
        canvas = { width, height: 1080 },
        semantic = buildFallbackSemanticPlan(input, canvas),
        signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const envelope = compileDashboardDraft({
          semantic,
          target: { ...target, canvas },
          userInput: input,
          source: 'fallback',
          designVariant: variant,
        });
        expect(envelope.draft.warnings).toEqual([]);
        signatures.add(designSignature(envelope));
        const all: typeof envelope.draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children)
              visit(
                item.children,
                item.attr.w -
                  (item.componentType === 'OverlayContainer' ? 24 : 0),
                item.attr.h -
                  (item.componentType === 'OverlayContainer' ? 68 : 0),
              );
          }
        };
        visit(envelope.draft.components, width, 1080);
        expect(all.map((item) => item.componentType)).toEqual(
          expect.arrayContaining([
            'TableScrollBoardPro',
            'TablesBasic',
            'SceneToolbar',
          ]),
        );
        const list = all.find(
          (item) => item.componentType === 'TableScrollBoardPro',
        )!;
        expect(list.attr.w).toBeGreaterThanOrEqual(320);
        expect(list.attr.h).toBeGreaterThanOrEqual(260);
        expect(list.option.dataset).toEqual([]);
        expect(
          (list.sampleOption!.dataset as unknown[]).length,
        ).toBeGreaterThan(0);
      }
      expect(signatures.size).toBe(3);
    },
  );
});

describe('业务标题与视觉预设协议', () => {
  it.each([
    [
      {
        title: '能耗成本总览',
        theme: 'dark-blue-industrial',
        modules: [{ kind: 'title', title: '能源统计' }],
      },
      '能耗成本总览',
    ],
    [
      {
        theme: 'dark-blue-industrial',
        modules: [{ kind: 'title', title: '能耗与成本分析' }],
      },
      '能耗与成本分析',
    ],
    [
      {
        title: '   ',
        theme: 'industrial-blue',
        modules: [{ type: 'title', title: '  运营数据驾驶舱  ' }],
      },
      '运营数据驾驶舱',
    ],
    [
      {
        title: {},
        theme: '历史业务标题',
        modules: [{ kind: 'title', title: '' }],
      },
      '历史业务标题',
    ],
    [
      {
        theme: 'North Plant Operations',
        modules: [{ kind: 'trend', title: 'Output' }],
      },
      'North Plant Operations',
    ],
    [{ modules: [{ kind: 'trend', title: '运行趋势' }] }, ''],
  ])(
    '按明确业务字段、标题模块和历史字段解析，不猜测标题语言：%j',
    (raw, expected) => {
      expect(normalizeSemanticPlan(raw)!.theme).toBe(expected);
    },
  );

  it.each([
    ['生成一个二维运营数据驾驶舱', '二维运营', '运营数据驾驶舱'],
    ['生成三维科技园的运营驾驶舱', '三维科技园', '三维科技园运行总览'],
    ['生成电解厂的数据驾驶舱', '电解厂', '电解厂本月生产看板'],
    ['生成华南工厂经营总览', '华南工厂', 'South Plant Operations'],
  ])('明确业务标题不再被实体前缀重写：%s', (input, entityRef, title) => {
    const raw = normalizeSemanticPlan({
      title,
      entityRef,
      modules: [
        { kind: 'title', title: '旧模块标题' },
        { kind: 'trend', title: '趋势' },
      ],
    })!;
    const semantic = finalizeSemanticPlan(input, raw, target.canvas);
    expect(semantic.theme).toBe(title);
    expect(semantic.entityRef).toBe(entityRef);
    expect(
      semantic.modules.find((module) => module.kind === 'title')!.title,
    ).toBe(title);
  });

  it('没有业务标题才由具体实体与配方补齐，旧 theme 仍兼容', () => {
    const raw = normalizeSemanticPlan({
      entityRef: '电解厂',
      modules: [{ kind: 'trend' }],
    })!;
    const semantic = finalizeSemanticPlan(
      '电解厂当月生产数据驾驶舱',
      raw,
      target.canvas,
    );
    expect(semantic.theme).toBe('电解厂生产数据驾驶舱');
    const legacy = normalizeSemanticPlan({
      theme: '旧页业务主标题',
      entityRef: '电解厂',
      modules: [{ kind: 'trend' }],
    })!;
    expect(finalizeSemanticPlan('', legacy, target.canvas).theme).toBe(
      '旧页业务主标题',
    );
  });

  it.each([
    ['生成一个二维运营数据驾驶舱', '运营数据驾驶舱'],
    ['生成一个二维经营总览驾驶舱', '经营数据总览'],
    ['做一个电解厂的数据驾驶舱', '电解厂生产数据驾驶舱'],
  ])(
    '无模型标题时页面类型不充当实体前缀，具体对象名保留：%s',
    (input, expected) => {
      expect(buildFallbackSemanticPlan(input, target.canvas).theme).toBe(
        expected,
      );
    },
  );

  it('具体业务对象中的三维二字不会从对象名中剥除', () => {
    const semantic = normalizeSemanticPlan({
      entityRef: '三维科技园',
      archetype: 'operations-overview',
      modules: [{ kind: 'trend' }],
    })!;
    expect(finalizeSemanticPlan('', semantic, target.canvas).theme).toBe(
      '三维科技园运营数据驾驶舱',
    );
  });

  it.each([
    ['生成二维能耗与成本分析页面，深蓝工业风', 'energy-cost', '能耗与成本分析'],
    [
      '生成二维生产设备运行监控页面，外部健康评分，深蓝工业风',
      'production-operations',
      '生产设备运行监控',
    ],
    [
      '生成一个二维运营数据驾驶舱，深蓝工业风',
      'operations-overview',
      '运营数据驾驶舱',
    ],
  ])(
    '三种真实问题的三候选均渲染同一个业务标题：%s',
    (input, archetype, title) => {
      const raw = normalizeSemanticPlan({
        theme: 'dark-blue-industrial',
        entityRef: archetype === 'operations-overview' ? '二维运营' : '',
        archetype,
        modules: [
          { kind: 'title', title },
          { kind: 'trend', title: '趋势' },
        ],
      })!;
      for (const designVariant of [
        'overview',
        'analysis',
        'operations',
      ] as const) {
        const envelope = compileDashboardDraft({
          semantic: raw,
          target,
          userInput: input,
          source: 'ai',
          designVariant,
        });
        expect(
          envelope.draft.components.find(
            (component) => component.componentType === 'ScreenMainTitle',
          )!.option.title,
        ).toBe(title);
        expect(envelope.draft.design.visualPreset).toBe('industrial-blue');
        expect(envelope.draft.design.archetype).toBe(archetype);
        expect(envelope.draft.warnings).toEqual([]);
      }
    },
  );

  it('提示词分别声明业务标题与视觉预设，实体可留空', () => {
    const prompt = buildSemanticPlanningPrompt({
      userInput: '生成一个二维运营数据驾驶舱',
      canvas: target.canvas,
      existingComponentCount: 0,
    });
    expect(prompt).toContain('只输出 JSON：{"title":""');
    expect(prompt).toContain('未指定具体对象时留空');
    expect(prompt).toContain('不要输出 theme 字段');
    expect(prompt).toContain('不要编造数值、日期、ID、坐标');
  });

  it('没有具体实体时业务标题变化不重抽示例数据', () => {
    const input = '创建二维经营总览页面';
    const semantic = finalizeSemanticPlan(input, null, target.canvas);
    expect(semantic.entityRef).toBe('');
    const compile = (theme: string) =>
      compileDashboardDraft({
        semantic: { ...semantic, theme },
        target,
        userInput: input,
        source: 'ai',
        now: new Date('2026-10-24T00:00:00Z'),
      });
    const first = compile('经营总览'),
      second = compile('经营指标复核');
    const data = (items: typeof first.draft.components): unknown[] =>
      items.flatMap((item) => [
        {
          key: item.key,
          dataset: item.sampleOption?.dataset,
          value: item.sampleOption?.value,
        },
        ...data(item.children || []),
      ]);
    expect(data(second.draft.components)).toEqual(data(first.draft.components));
    expect(
      second.draft.components.find(
        (item) => item.componentType === 'ScreenMainTitle',
      )!.option.title,
    ).toBe('经营指标复核');
  });
});

describe('帕累托配方复用 BarLine 与原记录', () => {
  it.each([
    '生成二维帕累托分析页面',
    '生成 Pareto 分析看板',
    '生成二八贡献分析页面',
  ])('%s 不被旧质量配方省略', (input) => {
    const sparse = normalizeSemanticPlan({
      archetype: 'quality-analysis',
      modules: [{ kind: 'histogram', title: '旧分布', metrics: [] }],
    })!;
    const semantic = finalizeSemanticPlan(input, sparse, target.canvas);
    expect(semantic.archetype).toBe('quality-pareto');
    expect(
      semantic.modules.some((module) => module.variant === 'paretoAnalysis'),
    ).toBe(true);
  });
  it('三个宽度与三候选不越界，模式分开构造且图表明细共用来源', () => {
    const input = '生成二维帕累托累计贡献分析页面';
    const signatures = new Map<number, Set<string>>();
    for (const width of [1000, 1920, 3200])
      for (const designVariant of [
        'overview',
        'analysis',
        'operations',
      ] as const) {
        const destination = { ...target, canvas: { width, height: 1080 } },
          semantic = buildFallbackSemanticPlan(input, destination.canvas);
        const { draft } = compileDashboardDraft({
          semantic,
          target: destination,
          userInput: input,
          source: 'fallback',
          designVariant,
        });
        expect(draft.warnings).toEqual([]);
        const all: typeof draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children) visit(item.children, item.attr.w, item.attr.h);
          }
        };
        visit(draft.components, width, 1080);
        if (!signatures.has(width)) signatures.set(width, new Set());
        signatures
          .get(width)!
          .add(
            JSON.stringify(all.map((item) => [item.componentType, item.attr])),
          );
        const chart = all.find((item) => item.componentType === 'BarLine')!,
          records = all.find((item) => item.componentType === 'TablesBasic')!;
        expect(chart.option.analysisMode).toBe('pareto');
        expect(chart.option.paretoThreshold).toBe('80');
        expect(chart.option.dataset).toBeNull();
        expect(records.option.dataset).toBeNull();
        expect(chart.sampleOption!.dataset).toEqual(
          records.sampleOption!.dataset,
        );
        expect(chart.option.filterScope).toBe(records.option.filterScope);
        expect(records.attr.h).toBeGreaterThanOrEqual(220);
        expect(chart.attr.w).toBeGreaterThanOrEqual(400);
        expect(chart.attr.h).toBeGreaterThanOrEqual(350);
      }
    expect([...signatures.values()].map((set) => set.size)).toEqual([3, 3, 3]);
  });
  it('显式三维仍优先，二维解除三维布局', () => {
    expect(
      buildFallbackSemanticPlan('生成三维设备帕累托分析页面', target.canvas)
        .layout,
    ).toBe('digital-twin');
    expect(
      buildFallbackSemanticPlan('不要三维，生成帕累托页面', target.canvas)
        .archetype,
    ).toBe('quality-pareto');
  });
});

describe('审查回归：编译结果', () => {
  it.each([
    [
      '生成园区数字孪生总览驾驶舱',
      'campus-twin',
      ['SceneLayerControl', 'SceneViewNavigator', 'SceneLegend', 'EntityTree'],
    ],
    [
      '生成三维楼宇设备管理页面',
      'building-management',
      ['BuildingFloorSelector', 'FloorPlanView', 'SceneLegend', 'EntityTree'],
    ],
    [
      '生成二维楼宇设备管理页面',
      'building-workbench',
      ['FloorPlanView', 'EntityTree'],
    ],
  ])('%s 使用专用编排和真实类型', (input, archetype, types) => {
    const widths =
      archetype === 'building-workbench' ? [1000, 1920, 3200] : [1920, 3200];
    for (const width of widths)
      for (const designVariant of [
        'overview',
        'analysis',
        'operations',
      ] as const) {
        const destination = { ...target, canvas: { width, height: 1080 } };
        const semantic = buildFallbackSemanticPlan(
          input as string,
          destination.canvas,
        );
        expect(semantic.archetype).toBe(archetype);
        const { draft } = compileDashboardDraft({
          semantic,
          target: destination,
          userInput: input as string,
          source: 'fallback',
          designVariant,
        });
        expect(draft.warnings).toEqual([]);
        const nodes = draft.components.flatMap((node) => [
          node,
          ...(node.children || []),
        ]);
        for (const type of types as string[])
          expect(nodes.some((node) => node.componentType === type)).toBe(true);
        expect(nodes.some((node) => node.componentType === 'W3DEditor')).toBe(
          archetype !== 'building-workbench',
        );
        expect(
          nodes.find((node) => node.componentType === 'TablesBasic')!.option
            .selectionMode,
        ).toBe('entities');
        for (const node of nodes)
          expect(
            node.attr.x >= 0 &&
              node.attr.y >= 0 &&
              node.attr.x + node.attr.w <= width &&
              node.attr.y + node.attr.h <= 1080,
          ).toBe(true);
        const plan = nodes.find(
          (node) => node.componentType === 'FloorPlanView',
        );
        if (plan) {
          expect(plan.option.dataset).toBeNull();
          expect(plan.option.floors).toEqual([]);
          expect(plan.option.linkScene).toBe(
            archetype !== 'building-workbench',
          );
          const tree = nodes.find(
            (node) => node.componentType === 'EntityTree',
          )!;
          expect(
            (plan.sampleOption!.dataset as any).source.map(
              (row: any) => row.entity,
            ),
          ).toEqual(
            (tree.sampleOption!.dataset as any).source.map(
              (row: any) => row.entity,
            ),
          );
        }
      }
  });
  it.each(['园区设备监控大屏', '二维楼宇设备监控大屏'])(
    '%s 不因地点词增加三维底座',
    (input) => {
      const semantic = buildFallbackSemanticPlan(input, target.canvas);
      expect(semantic.layout).toBe('standard');
    },
  );
  it('停用旧语义计划中的二维 GIS 模块', () => {
    const semantic = normalizeSemanticPlan({
      modules: [{ kind: 'gisMap', title: '实体地图', metrics: [] }],
    });
    expect(semantic?.modules.map(item => item.kind) ?? []).not.toContain('gisMap');
  });
  it('同名设备在线率在指标和仪表盘一致，区域排名使用设备状态比例', () => {
    const semantic = normalizeSemanticPlan({
      modules: [
        {
          kind: 'metricRow',
          title: '在线概况',
          metrics: [{ name: '设备在线率', unit: '%' }],
        },
        {
          kind: 'gauge',
          title: '设备在线率',
          metrics: [{ name: '设备在线率', unit: '%' }],
        },
        {
          kind: 'ranking',
          title: '区域设备在线率',
          metrics: [{ name: '设备在线率', unit: '%' }],
        },
      ],
    })!;
    const { draft } = compileDashboardDraft({
      semantic,
      target,
      userInput: '生产BI页面',
      source: 'ai',
    });
    const metrics = draft.components.filter(
      (item) =>
        item.componentType === 'ScreenMetricValue' &&
        item.sampleOption?.title === '设备在线率',
    );
    const gauge = draft.components.find(
      (item) => item.componentType === 'Dial',
    )!;
    expect(metrics).toHaveLength(2);
    expect(Number(metrics[0].sampleOption!.value)).toBe(
      Number(metrics[1].sampleOption!.value),
    );
    expect(gauge.sampleOption!.dataset).toBeCloseTo(
      Number(metrics[0].sampleOption!.value),
      1,
    );
    const ranking = draft.components.find(
      (item) => item.componentType === 'BarCrossrange',
    )!;
    const source = (
      ranking.sampleOption!.dataset as { source: Array<Record<string, number>> }
    ).source;
    expect(source.every((row) => row['%'] >= 0 && row['%'] <= 100)).toBe(true);
  });
  it('模型未规划信息栏时仍输出 SAMPLE 标识', () => {
    const semantic = normalizeSemanticPlan({
      modules: [{ kind: 'trend', metrics: ['产量'] }],
    })!;
    const { draft } = compileDashboardDraft({ semantic, target, source: 'ai' });
    const info = draft.components.find(
      (component) => component.componentType === 'ScreenTopInfoBar',
    )!;
    expect(info.sampleOption!.rightSubValue).toBe('SAMPLE');
    expect(info.option.rightSubValue).toBe('PENDING');
  });
  it('无 userInput 的二次编译保留已定稿主题和密度', () => {
    const semantic = buildFallbackSemanticPlan('深蓝宽松车间设备监控大屏');
    const { draft } = compileDashboardDraft({
      semantic,
      target,
      source: 'fallback',
    });
    expect(draft.design).toEqual({
      archetype: 'equipment-monitoring',
      visualPreset: 'industrial-blue',
      density: 'comfortable',
    });
  });

  it.each(['车间设备监控大屏', '厂区能耗三维大屏'])(
    '单模块最小高度放不下时丢弃而非越界：%s',
    (text) => {
      const semantic = buildFallbackSemanticPlan(text);
      semantic.modules = semantic.modules.filter((module) =>
        ['title', 'metricRow', 'trendDual', 'trend'].includes(module.kind),
      );
      const canvas = { width: 800, height: 300 };
      const { draft } = compileDashboardDraft({
        semantic,
        target: { ...target, canvas },
        source: 'fallback',
      });
      expect(draft.warnings.some((warning) => warning.includes('已略过'))).toBe(
        true,
      );
      draft.components.forEach(({ attr }) => {
        expect(attr.y + attr.h).toBeLessThanOrEqual(canvas.height);
        expect(attr.x + attr.w).toBeLessThanOrEqual(canvas.width);
      });
    },
  );

  it('真实 Dial 补丁在 pending 时关闭读数/进度并显示文字，sample 才提供数字', () => {
    const semantic = buildFallbackSemanticPlan('厂区能耗三维大屏');
    const { draft } = compileDashboardDraft({
      semantic,
      target,
      source: 'fallback',
    });
    const dial = draft.components.find(
      (component) => component.componentType === 'Dial',
    )!;
    expect(dial.option.dataset).toBeNull();
    expect(dial.option.graphic).toMatchObject([
      { style: { text: '待接入数据' } },
    ]);
    expect(dial.option.series).toMatchObject([
      {
        pointer: { show: false },
        detail: { show: false },
        progress: { show: false },
      },
    ]);
    expect(dial.sampleOption!.dataset).toEqual(expect.any(Number));
    expect(dial.sampleOption!.graphic).toEqual([]);
    const table = draft.components.find(
      (component) => component.componentType === 'ScreenDataTable',
    )!;
    expect(
      (table.option.dataset as Array<Record<string, unknown>>).every(
        (row) => row['状态'] === '--' && row['累计值'] === '--',
      ),
    ).toBe(true);
  });
});

describe('驾驶舱语义计划', () => {
  it('意图关键词命中 CHART 范围内的驾驶舱请求', () => {
    expect(
      DASHBOARD_INTENT_PATTERN.test(
        '基于现在的组件实现数据驾驶舱，显示当月电解厂的数据。',
      ),
    ).toBe(true);
    expect(DASHBOARD_INTENT_PATTERN.test('把标题字号调大一点')).toBe(false);
  });

  it('归一化会丢弃模型越权的字段并保留合法模块', () => {
    const plan = normalizeSemanticPlan({
      theme: '电解厂生产数据驾驶舱',
      entityRef: '电解厂',
      modules: [
        {
          kind: 'metricRow',
          title: '核心指标',
          metrics: [{ name: '产量', unit: '吨' }],
        },
        {
          kind: 'trend',
          title: '趋势',
          metrics: [{ name: '产量', unit: '吨' }],
          dimension: '日期',
        },
        // 非法模块被丢弃
        {
          kind: 'hacker',
          title: 'x',
          coordinates: { x: 10, y: 20 },
          value: 12345,
        },
        'junk',
      ],
    });
    expect(plan).not.toBeNull();
    expect(plan!.modules).toHaveLength(2);
    expect(plan!.modules[0].metrics[0]).toEqual({ name: '产量', unit: '吨' });
    expect(JSON.stringify(plan)).not.toContain('coordinates');
    expect(JSON.stringify(plan)).not.toContain('12345');
  });

  it('全部模块非法时返回 null（走本地兜底）', () => {
    expect(normalizeSemanticPlan({ modules: [{ kind: 'nope' }] })).toBeNull();
    expect(normalizeSemanticPlan(null)).toBeNull();
    expect(normalizeSemanticPlan('text')).toBeNull();
  });

  it('本地兜底计划在宽画布下产出 8 个模块且不含数值', () => {
    const plan = buildFallbackSemanticPlan('电解厂当月生产数据驾驶舱', {
      width: 1920,
      height: 1080,
    });
    expect(plan.modules).toHaveLength(8);
    expect(plan.entityRef).toBe('电解厂');
    const serialized = JSON.stringify(plan);
    // 不允许出现任何像样的业务数值（仅允许结构里的 id/kind 等字面量）
    expect(serialized).not.toMatch(/"value"\s*:\s*\d/);
  });

  it('实体名提取', () => {
    expect(
      extractEntityLabel(
        '基于现在的组件实现数据驾驶舱，显示当月电解厂的数据。',
      ),
    ).toBe('');
    expect(extractEntityLabel('做一个电解厂的数据驾驶舱')).toBe('电解厂');
  });

  it('规划提示词包含能力目录与画布信息', () => {
    const prompt = buildSemanticPlanningPrompt({
      userInput: 'test',
      canvas: { width: 1920, height: 1080 },
      existingComponentCount: 0,
    });
    expect(prompt).toContain('1920 x 1080');
    expect(prompt).toContain('kind: metricRow');
    expect(prompt).toContain('不要编造数值');
  });
});

describe('驾驶舱布局编译器', () => {
  const fallback = buildFallbackSemanticPlan('电解厂当月生产数据驾驶舱', {
    width: 1920,
    height: 1080,
  });

  it('所有组件都在画布内且互不越界', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    const { width, height } = target.canvas;
    envelope.draft.components.forEach((component) => {
      const { x, y, w, h } = component.attr;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(width);
      expect(y + h).toBeLessThanOrEqual(height);
    });
  });

  it('内容组件之间无重叠（同层级 zIndex=4）', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    const contents = envelope.draft.components.filter(
      (item) => item.attr.zIndex === 4,
    );
    expect(contents.length).toBeGreaterThan(3);
    for (let i = 0; i < contents.length; i += 1) {
      for (let j = i + 1; j < contents.length; j += 1) {
        const a = contents[i].attr;
        const b = contents[j].attr;
        const overlap =
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });

  it('数据组件同时携带待接入与示例两种补丁，示例值确定性可复现', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    const metric = envelope.draft.components.find(
      (item) => item.componentType === 'ScreenMetricValue',
    );
    expect(metric).toBeDefined();
    expect(metric!.option.value).toBe('--');
    const sampleA = (metric!.sampleOption as Record<string, unknown>).value;
    const again = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    const metricAgain = again.draft.components.find(
      (item) => item.componentType === 'ScreenMetricValue',
    );
    expect((metricAgain!.sampleOption as Record<string, unknown>).value).toBe(
      sampleA,
    );
  });

  it('待接入模式图表数据全部为 null，示例模式有确定数值', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    const trend = envelope.draft.components.find(
      (item) => item.componentType === 'LineCommon',
    );
    expect(trend).toBeDefined();
    const pendingSource = (trend!.option.dataset as Record<string, unknown[]>)
      .source as Record<string, unknown>[];
    expect(pendingSource.length).toBeGreaterThan(0);
    pendingSource.forEach((row) => {
      Object.keys(row).forEach((key) => {
        if (key !== '日期') expect(row[key]).toBeNull();
      });
    });
    const sampleSource = (
      (trend!.sampleOption as Record<string, unknown>).dataset as Record<
        string,
        unknown[]
      >
    ).source as Record<string, unknown>[];
    const seriesKey = Object.keys(sampleSource[0]).find(
      (key) => key !== '日期',
    );
    expect(seriesKey).toBeTruthy();
    expect(sampleSource[0][seriesKey!]).toEqual(expect.any(Number));
  });

  it('小画布空间不足时裁剪模块并给出告警', () => {
    const smallTarget: DashboardDraftTarget = {
      ...target,
      canvas: { width: 1024, height: 600 },
    };
    const envelope = compileDashboardDraft({
      semantic: buildFallbackSemanticPlan('驾驶舱', {
        width: 1024,
        height: 600,
      }),
      target: smallTarget,
      source: 'fallback',
    });
    const serialized = JSON.stringify(envelope.draft.components);
    // 裁剪后仍然必须在画布内
    envelope.draft.components.forEach((component) => {
      expect(component.attr.y + component.attr.h).toBeLessThanOrEqual(600);
      expect(component.attr.x + component.attr.w).toBeLessThanOrEqual(1024);
    });
    expect(serialized.length).toBeGreaterThan(0);
  });

  it('目标页面信息原样绑定到草稿', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'ai',
    });
    expect(envelope.schemaVersion).toBe('glrich.chart-dashboard-draft/v1');
    expect(envelope.applyMode).toBe('review_only');
    expect(envelope.target.projectId).toBe('p1');
    expect(envelope.target.pageUid).toBe('pg1');
    expect(envelope.target.baseProjectRevision).toBe(3);
    expect(envelope.draft.defaultDataMode).toBe('pending');
  });
});

describe('数字孪生（digital-twin）布局', () => {
  const canvas = { width: 1920, height: 1080 };
  const twinTarget: DashboardDraftTarget = { ...target, canvas };
  const twinFallback = buildFallbackSemanticPlan(
    '厂区数字孪生三维驾驶舱',
    canvas,
  );
  // standard 布局的对照基准（普通驾驶舱不受数字孪生改动影响）
  const fallback = buildFallbackSemanticPlan(
    '电解厂当月生产数据驾驶舱',
    canvas,
  );

  const intersect = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('意图检测：数字孪生/三维命中，普通驾驶舱不命中', () => {
    const { detectDashboardLayout } = jest.requireActual<
      typeof import('./dashboard-capabilities')
    >('./dashboard-capabilities');
    expect(detectDashboardLayout('做一个厂区数字孪生3D大屏')).toBe(
      'digital-twin',
    );
    expect(detectDashboardLayout('做一个生产数据驾驶舱')).toBe('standard');
    expect(buildFallbackSemanticPlan('厂区数字孪生驾驶舱', canvas).layout).toBe(
      'digital-twin',
    );
    expect(fallback.layout).toBe('standard');
  });

  it('W3DEditor 铺底：是组件数组第一项、全画布且唯一', () => {
    const envelope = compileDashboardDraft({
      semantic: twinFallback,
      target: twinTarget,
      source: 'fallback',
    });
    expect(envelope.draft.layout).toBe('digital-twin');
    const stages = envelope.draft.components.filter(
      (item) => item.componentType === W3D_EDITOR_COMPONENT_TYPE,
    );
    expect(stages).toHaveLength(1);
    const first = envelope.draft.components[0];
    expect(first.componentType).toBe(W3D_EDITOR_COMPONENT_TYPE);
    expect(first.attr).toEqual({
      x: 0,
      y: 0,
      w: canvas.width,
      h: canvas.height,
      zIndex: -1,
    });
    // 展示形态：非编辑模式、工具面板收起
    const option = first.option;
    expect(option.editMode).toBe(false);
    expect(option.readonly).toBe(true);
    expect(option.projectData).toBeNull();
  });

  it('中央净空：除三维底座外没有任何组件与三维保留区相交', () => {
    const envelope = compileDashboardDraft({
      semantic: twinFallback,
      target: twinTarget,
      source: 'fallback',
      userInput: '厂区数字孪生三维驾驶舱',
    });
    // 必须用编译期同一份分区（侧栏宽度由配方声明），否则会把正确布局判成越界
    const center = dashboardTwinRegions(twinFallback, canvas).center;
    const twoD = envelope.draft.components.slice(1);
    expect(twoD.length).toBeGreaterThan(0);
    twoD.forEach((component) => {
      expect(intersect(component.attr, center)).toBe(false);
    });
    // 覆盖四周：标题在顶部条、信息栏在底部条、其余面板分列左右
    const title = envelope.draft.components.find(
      (item) => item.componentType === 'ScreenMainTitle',
    );
    const infoBar = envelope.draft.components.find(
      (item) => item.componentType === 'ScreenTopInfoBar',
    );
    expect(title!.attr.y).toBe(0);
    expect(infoBar!.attr.y + infoBar!.attr.h).toBe(canvas.height);
    const panels = twoD.filter(
      (item) => item.componentType === 'ScreenSectionCard',
    );
    expect(panels.length).toBeGreaterThan(2);
    panels.forEach((panel) => {
      const inLeft = panel.attr.x < center.x;
      const inRight = panel.attr.x >= center.x + center.w;
      expect(inLeft || inRight).toBe(true);
    });
  });

  it('侧栏面板等高分配：按权重而非等分，且不超出中央保留区高度', () => {
    const envelope = compileDashboardDraft({
      semantic: twinFallback,
      target: twinTarget,
      source: 'fallback',
      userInput: '厂区数字孪生三维驾驶舱',
    });
    const regions = dashboardTwinRegions(twinFallback, canvas);
    const panels = envelope.draft.components.filter(
      (item) => item.componentType === 'ScreenSectionCard',
    );
    const left = panels.filter((panel) => panel.attr.x < regions.center.x);
    const right = panels.filter(
      (panel) => panel.attr.x >= regions.center.x + regions.center.w,
    );
    // 两列各自填满中央区高度（末项下沿 = 中央区下沿），且同一列内高度不全等
    [left, right].forEach((column) => {
      expect(column.length).toBeGreaterThan(1);
      const bottom = Math.max(
        ...column.map((panel) => panel.attr.y + panel.attr.h),
      );
      expect(bottom).toBeLessThanOrEqual(regions.center.y + regions.center.h);
      expect(bottom).toBeGreaterThan(regions.center.y + regions.center.h - 40);
      const heights = new Set(column.map((panel) => panel.attr.h));
      expect(heights.size).toBeGreaterThan(1);
    });
  });

  it('场景来源透传到草稿', () => {
    const reuse = compileDashboardDraft({
      semantic: twinFallback,
      target: twinTarget,
      source: 'ai',
      sceneSource: 'reuse',
    });
    expect(reuse.draft.scene.source).toBe('reuse');
    const empty = compileDashboardDraft({
      semantic: twinFallback,
      target: twinTarget,
      source: 'ai',
    });
    expect(empty.draft.scene.source).toBe('empty');
  });

  it('standard 布局不受影响：不出现三维组件', () => {
    const envelope = compileDashboardDraft({
      semantic: fallback,
      target,
      source: 'fallback',
    });
    expect(envelope.draft.layout).toBe('standard');
    expect(
      envelope.draft.components.some(
        (item) => item.componentType === W3D_EDITOR_COMPONENT_TYPE,
      ),
    ).toBe(false);
  });

  it('提示词按意图告知布局约束', () => {
    const twinPrompt = buildSemanticPlanningPrompt({
      userInput: '厂区数字孪生大屏',
      canvas,
      existingComponentCount: 0,
    });
    expect(twinPrompt).toContain('digital-twin');
    const standardPrompt = buildSemanticPlanningPrompt({
      userInput: '生产数据驾驶舱',
      canvas,
      existingComponentCount: 0,
    });
    expect(standardPrompt).toContain('"standard"');
  });
});

describe('四种配方的版面自检（1920x1080）', () => {
  const canvas = { width: 1920, height: 1080 };
  const cases: Array<{ name: string; input: string }> = [
    { name: '三维能耗', input: '厂区能耗数字孪生大屏' },
    { name: '二维设备监控', input: '车间设备监控大屏' },
    { name: '三维区域治理', input: '园区治理三维大屏' },
    { name: '指挥态势', input: 'GIS 指挥态势大屏' },
    { name: '多维 BI 分析', input: '生成多维 BI 分析页面' },
    { name: '设备数字孪生', input: '生成设备数字孪生驾驶舱' },
  ];

  const intersect = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  cases.forEach(({ name, input }) => {
    it(`${name}：组件都在画布内、内容不重叠、无空间不足告警`, () => {
      const semantic = buildFallbackSemanticPlan(input, canvas);
      const envelope = compileDashboardDraft({
        semantic,
        target: { ...target, canvas },
        source: 'fallback',
        userInput: input,
      });

      envelope.draft.components.forEach((component) => {
        const { x, y, w, h } = component.attr;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(canvas.width);
        expect(y + h).toBeLessThanOrEqual(canvas.height);
      });

      // 内容组件（zIndex=4）互不重叠：重叠表现为"某个模块被盖住"
      const contents = envelope.draft.components.filter(
        (item) => item.attr.zIndex === 4,
      );
      expect(contents.length).toBeGreaterThan(3);
      for (let i = 0; i < contents.length; i += 1) {
        for (let j = i + 1; j < contents.length; j += 1) {
          expect(intersect(contents[i].attr, contents[j].attr)).toBe(false);
        }
      }

      if (semantic.layout === 'digital-twin') {
        const center = dashboardTwinRegions(semantic, canvas).center;
        envelope.draft.components.slice(1).forEach((component) => {
          expect(intersect(component.attr, center)).toBe(false);
        });
      }

      // 1920x1080 下不应出现"空间不足"：出现说明配方权重与最小尺寸配不平，
      // 那正是"AI 生成的驾驶舱看着挤/被裁"的机械原因
      const spaceWarnings = envelope.draft.warnings.filter(
        (warning) =>
          warning.includes('空间不足') ||
          warning.includes('高度不足') ||
          warning.includes('已略过'),
      );
      expect(spaceWarnings).toEqual([]);
      expect(envelope.draft.design.archetype).toBe(semantic.archetype);
    });
  });

  it('正文高度不小于组件要求的最小高度（不是拿面板高度冒充）', () => {
    const input = '厂区能耗数字孪生大屏';
    const semantic = buildFallbackSemanticPlan(input, canvas);
    const envelope = compileDashboardDraft({
      semantic,
      target: { ...target, canvas },
      source: 'fallback',
      userInput: input,
    });
    const spacing = resolveSpacing(semantic.density);
    const panels = envelope.draft.components.filter(
      (item) => item.componentType === 'ScreenSectionCard',
    );
    expect(panels.length).toBeGreaterThan(4);
    panels.forEach((panel) => {
      const module = semantic.modules.find(
        (item) => `${item.id}:panel` === panel.key,
      );
      expect(module).toBeDefined();
      const capability = DASHBOARD_CAPABILITIES.find(
        (item) => item.kind === module!.kind,
      );
      if (!capability) return;
      const bodyH = panel.attr.h - spacing.headerH - 8;
      expect(bodyH).toBeGreaterThanOrEqual(capability.minBody.h);
    });
  });
});

describe('版面人工检查（需 DASHBOARD_DUMP=1）', () => {
  const dumpEnabled = process.env.DASHBOARD_DUMP === '1';
  (dumpEnabled ? it : it.skip)('打印四种配方的模块/几何/样例值摘要', () => {
    const canvas = { width: 1920, height: 1080 };
    [
      '厂区能耗数字孪生大屏',
      '车间设备监控大屏',
      '园区治理三维大屏',
      'GIS 指挥态势大屏',
    ].forEach((input) => {
      const semantic = buildFallbackSemanticPlan(input, canvas);
      const envelope = compileDashboardDraft({
        semantic,
        target: { ...target, canvas },
        source: 'fallback',
        userInput: input,
      });
      const draft = envelope.draft;
      const lines: string[] = [];
      lines.push(
        `\n=== ${input} → ${draft.design.archetype} / ${draft.design.visualPreset} / ${draft.design.density} / ${draft.layout} ===`,
      );
      semantic.modules.forEach((module) => {
        const panel = draft.components.find(
          (item) => item.key === `${module.id}:panel`,
        );
        if (!panel) return;
        const contents = draft.components
          .filter(
            (item) =>
              item.key.startsWith(`${module.id}:`) &&
              item.key !== `${module.id}:panel`,
          )
          .map(
            (item) => `${item.componentType}(${item.attr.w}×${item.attr.h})`,
          );
        lines.push(
          `  ${module.priority.padEnd(10)} w=${String(module.weight).padEnd(4)} span=${module.span} ${module.title} @${panel.attr.x},${panel.attr.y} ${panel.attr.w}×${panel.attr.h} → ${contents.join(', ')}`,
        );
      });
      const metric = draft.components.find(
        (item) => item.componentType === 'ScreenMetricValue',
      );
      if (metric) {
        const pending = metric.option;
        const sample = metric.sampleOption || {};
        lines.push(
          `  指标样例「${String(pending.title)}」: 待接入=${String(pending.value)} / 示例=${String(sample.value)}${String(sample.unit)}`,
        );
      }
      const gauge = draft.components.find(
        (item) => item.componentType === 'Dial',
      );
      if (gauge) {
        lines.push(`  仪表盘 dataset: 待接入=${String(gauge.option.dataset)}`);
      }
      lines.push(
        `  告警(${draft.warnings.length}): ${draft.warnings.join(' | ')}`,
      );
      console.log(lines.join('\n'));
    });
    expect(true).toBe(true);
  });
});

describe('A1 分析与孪生受控编译', () => {
  const compile = (input: string) =>
    compileDashboardDraft({
      semantic: buildFallbackSemanticPlan(input, target.canvas),
      target,
      userInput: input,
      source: 'fallback',
      now: new Date('2026-10-22T08:00:00Z'),
    }).draft;

  it.each([
    ['生成多维 BI 分析页面', 'bi-analysis', 'pivot'],
    ['生成设备数字孪生驾驶舱', 'equipment-twin', 'sceneLayers'],
  ])('明确需求 %s 不会被模型旧配方或缺失模块覆盖', (input, archetype, kind) => {
    const model = normalizeSemanticPlan({
      archetype: 'generic',
      modules: [{ kind: 'trend', title: '替代图', option: { dataset: [999] } }],
    })!;
    const semantic = finalizeSemanticPlan(input, model, target.canvas);
    expect(semantic.archetype).toBe(archetype);
    expect(semantic.modules.some((module) => module.kind === kind)).toBe(true);
    expect(JSON.stringify(semantic)).not.toContain('999');
  });

  it.each(['生成多维 BI 分析页面', '生成设备数字孪生驾驶舱'])('%s 的当前实体状态必须明确选择，不默认挑第一行', userInput => {
    const draft = compile(userInput);
    const status = draft.components.find(component => component.componentType === 'StatusIndicator')!;
    expect(status.option).toMatchObject({ requireEntitySelection: true, timeField: 'time', updatedAtField: 'time', timeZone: 'Asia/Shanghai' });
    expect(status.sampleOption).toMatchObject({ requireEntitySelection: true, timeField: 'time' });
  });

  it('多维 BI 的透视、目标、时段与状态共用实体且待接入不带示例数值', () => {
    const draft = compile('生成多维 BI 分析页面');
    expect(draft.design.archetype).toBe('bi-analysis');
    const items = [
      'PivotTable',
      'BulletChart',
      'StateTimeline',
      'StatusIndicator',
    ].map((type) => {
      const item = draft.components.find(
        (component) => component.componentType === type,
      )!;
      expect(item).toBeDefined();
      expect(item.option.dataMode).toBe('pending');
      expect(item.option.dataset).toBeNull();
      expect(item.sampleOption?.dataMode).toBe('sample');
      return item;
    });
    const rows = items.map(
      (item) =>
        (
          item.sampleOption!.dataset as {
            source: Array<Record<string, unknown>>;
          }
        ).source,
    );
    expect(
      (items[1].sampleOption!.fields as Record<string, unknown>).category,
    ).toBe('name');
    expect(rows[0].length).toBeGreaterThan(0);
    for (const records of rows)
      expect([...new Set(records.map((row) => row.entity))]).toEqual([
        ...new Set(rows[0].map((row) => row.entity)),
      ]);
    const total = rows[0].reduce((sum, row) => sum + Number(row.value), 0);
    const metric = draft.components.find(
      (component) =>
        component.componentType === 'ScreenMetricValue' &&
        component.sampleOption?.title === '累计总量',
    )!;
    expect(Number(String(metric.sampleOption?.value).replace(/,/g, ''))).toBe(
      total,
    );
    for (const row of rows[2]) {
      expect(row.start).toBe(draft.period.start);
      expect(row.end).toBe(draft.period.end);
    }
  });

  it('设备孪生只复用真实场景，不编造图层、视角与工程资源', () => {
    const draft = compile('生成设备数字孪生驾驶舱');
    expect(draft.design.archetype).toBe('equipment-twin');
    expect(draft.components[0].componentType).toBe('W3DEditor');
    expect(draft.components[0].option.projectData).toBeNull();
    for (const type of ['SceneLayerControl', 'SceneViewNavigator']) {
      const item = draft.components.find(
        (component) => component.componentType === type,
      )!;
      expect(item.option.sceneRef).toBe('');
      expect(item.sampleOption).toEqual(item.option);
      expect(item.option.dataset).toBeUndefined();
    }
  });
});

describe('周期比较区块受控编译', () => {
  it.each([1000, 1920, 3200])(
    '%i 宽度下指标与目标分别构造 pending/sample，复用同一批逐日基期记录',
    (width) => {
      const semantic = normalizeSemanticPlan({
        modules: [{ kind: 'kpiCompare', title: '累计量与目标' }],
      })!;
      const { draft } = compileDashboardDraft({
        semantic,
        target: { ...target, canvas: { width, height: 1080 } },
        userInput: '指标概况',
        source: 'ai',
      });
      expect(draft.warnings).toEqual([]);
      const group = draft.components.find(
        (item) => item.componentType === 'Container',
      )!;
      expect(group.children!.map((item) => item.componentType)).toEqual([
        'IndicatorCard',
        'BulletChart',
      ]);
      for (const child of group.children!) {
        expect(child.option.dataset).toBeNull();
        expect(child.sampleOption!.dataMode).toBe('sample');
        expect(child.sampleOption!.dataset).toBeTruthy();
      }
      expect(group.children![0].sampleOption!.dataset).toEqual(
        group.children![1].sampleOption!.dataset,
      );
    },
  );
});

describe('经营、目标与分布整页配方', () => {
  it.each([
    '生成经营总览驾驶舱',
    '生成目标达成分析页面',
    '生成质量分布分析页面',
  ])('%s 在多宽度和三种设计下完整编译', (input) => {
    for (const width of [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 };
        const semantic = buildFallbackSemanticPlan(input, canvas);
        const { draft } = compileDashboardDraft({
          semantic,
          target: { ...target, canvas },
          userInput: input,
          source: 'fallback',
          designVariant: variant,
        });
        signatures.add(designSignature({ draft } as never));
        expect(draft.warnings).toEqual([]);
        const visit = (
          items: typeof draft.components,
          parent = { w: width, h: 1080 },
        ): void => {
          for (const item of items) {
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(parent.w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(parent.h);
            if (item.children) visit(item.children, item.attr);
          }
        };
        visit(draft.components);
      }
      expect(signatures.size).toBe(3);
    }
  });
});

describe('告警中心的事件与实体详情布局', () => {
  it('三种宽度的三候选均完整且嵌套内容位于详情正文内', () => {
    for (const width of [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 },
          userInput = '生成告警事件中心，包含实体详情和定位';
        const semantic = buildFallbackSemanticPlan(userInput, canvas);
        expect(semantic.archetype).toBe('alarm-center');
        const envelope = compileDashboardDraft({
          semantic,
          target: { ...target, canvas },
          userInput,
          source: 'fallback',
          designVariant: variant,
        });
        expect(envelope.draft.warnings).toEqual([]);
        signatures.add(designSignature(envelope));
        const all: typeof envelope.draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children)
              visit(
                item.children,
                item.attr.w -
                  (item.componentType === 'OverlayContainer' ? 24 : 0),
                item.attr.h -
                  (item.componentType === 'OverlayContainer' ? 68 : 0),
              );
          }
        };
        visit(envelope.draft.components, width, 1080);
        expect(all.map((item) => item.componentType)).toEqual(
          expect.arrayContaining([
            'EventFeed',
            'TablesBasic',
            'OverlayContainer',
            'SceneToolbar',
          ]),
        );
        for (const item of all.filter((item) =>
          ['EventFeed', 'TablesBasic'].includes(item.componentType),
        )) {
          expect(item.option.dataset).toBeNull();
          expect(item.sampleOption?.dataset).toBeDefined();
        }
        const events = all.find((item) => item.componentType === 'EventFeed')!
          .sampleOption!.dataset as { source: Array<Record<string, unknown>> };
        expect(new Set(events.source.map((row) => row.record)).size).toBe(
          events.source.length,
        );
        const devices = all.find(
          (item) => item.componentType === 'TablesBasic',
        )!.sampleOption!.dataset as { source: Array<Record<string, unknown>> };
        expect(
          events.source.every((row) =>
            devices.source.some((device) => device.entity === row.entity),
          ),
        ).toBe(true);
        expect(
          events.source.every((row) => !Object.hasOwn(row, 'sceneEntity')),
        ).toBe(true);
      }
      expect(signatures.size).toBe(3);
    }
  });
});

describe('生产、健康与运行数据配方', () => {
  it.each([
    '生成生产设备运行监控页面',
    '生成设备健康分析页面',
    '生成运营数据驾驶舱',
  ])('%s 的三个宽度和三种设计保持模块完整、几何与语义一致', (userInput) => {
    for (const width of [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 },
          semantic = buildFallbackSemanticPlan(userInput, canvas),
          envelope = compileDashboardDraft({
            semantic,
            target: { ...target, canvas },
            userInput,
            source: 'fallback',
            designVariant: variant,
          });
        expect(envelope.draft.warnings).toEqual([]);
        signatures.add(designSignature(envelope));
        const all: typeof envelope.draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children) visit(item.children, item.attr.w, item.attr.h);
          }
        };
        visit(envelope.draft.components, width, 1080);
        if (userInput.includes('运营')) {
          expect(
            all.filter((item) => item.componentType === 'ScreenMetricValue'),
          ).toHaveLength(3);
          expect(
            all.find((item) => item.option.analysisMode === 'quality'),
          ).toBeDefined();
        } else {
          expect(all.map((item) => item.componentType)).toEqual(
            expect.arrayContaining([
              'TablesBasic',
              'StateTimeline',
              'LineCommon',
              userInput.includes('生产') ? 'StatusMatrix' : 'StatusIndicator',
            ]),
          );
          const data = all.find(
            (item) => item.componentType === 'TablesBasic',
          )!;
          expect(
            (
              data.sampleOption!.dataset as {
                source: Array<Record<string, unknown>>;
              }
            ).source.every((row) => !Object.hasOwn(row, 'healthScore')),
          ).toBe(true);
        }
        for (const item of all.filter((item) =>
          [
            'StatusMatrix',
            'StatusIndicator',
            'StateTimeline',
            'LineCommon',
            'ScreenMetricValue',
          ].includes(item.componentType),
        )) {
          expect(item.option.dataset).toBeNull();
          expect(item.sampleOption?.dataset).toBeDefined();
        }
      }
      expect(signatures.size).toBe(3);
    }
  });
});

describe('巡检、摄像头、运输与历史页面', () => {
  it.each([
    '生成巡检任务工作台',
    '生成摄像头视频监控页面',
    '生成运输巡检驾驶舱',
    '生成时空复盘驾驶舱',
  ])('%s 保持内容完整、三种几何及三维净空', (userInput) => {
    const spatial = /运输巡检|时空复盘/.test(userInput);
    for (const width of spatial ? [1920, 2560, 3200] : [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 },
          semantic = buildFallbackSemanticPlan(userInput, canvas),
          env = compileDashboardDraft({
            semantic,
            target: { ...target, canvas },
            userInput,
            source: 'fallback',
            designVariant: variant,
          });
        expect(env.draft.warnings).toEqual([]);
        signatures.add(designSignature(env));
        const all: typeof env.draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children) visit(item.children, item.attr.w, item.attr.h);
            else {
              const cap = DASHBOARD_CAPABILITIES.find(
                (c) => c.componentType === item.componentType,
              );
              if (cap && !['title', 'infoBar'].includes(cap.kind)) {
                expect(item.attr.w).toBeGreaterThanOrEqual(cap.minBody.w);
                expect(item.attr.h).toBeGreaterThanOrEqual(cap.minBody.h);
              }
            }
          }
        };
        visit(env.draft.components, width, 1080);
        const expected = userInput.includes('时空')
          ? [
              'EntityTree',
              'SceneToolbar',
              'SceneTimeController',
              'EventFeed',
              'StateTimeline',
              'LineCommon',
              'TabsContainer',
              'TablesBasic',
            ]
          : userInput.includes('运输')
            ? [
                'EntityTree',
                'SceneToolbar',
                'SceneTimeController',
                'GanttChart',
              ]
            : userInput.includes('摄像头')
              ? ['EntityTree', 'SceneToolbar', 'VideoWall', 'TablesBasic']
              : ['GanttChart', 'SceneToolbar', 'EventFeed', 'TablesBasic'];
        expect(all.map((c) => c.componentType)).toEqual(
          expect.arrayContaining(expected),
        );
        for (const item of all.filter((c) =>
          [
            'EntityTree',
            'GanttChart',
            'SceneTimeController',
            'EventFeed',
            'VideoWall',
            'TablesBasic',
          ].includes(c.componentType),
        )) {
          expect(item.option.dataset).toBeNull();
          expect(item.sampleOption?.dataset).toBeDefined();
        }
        if (spatial) {
          expect(env.draft.components[0].componentType).toBe('W3DEditor');
          const center = dashboardTwinRegions(semantic, canvas).center;
          for (const item of env.draft.components.slice(1)) {
            const r = item.attr;
            expect(
              r.x + r.w <= center.x ||
                r.x >= center.x + center.w ||
                r.y + r.h <= center.y ||
                r.y >= center.y + center.h,
            ).toBe(true);
          }
        }
        if (userInput.includes('摄像头')) {
          const video = all.find((c) => c.componentType === 'VideoWall')!;
          expect(video.option.sampleMediaPreset).toBe('none');
          expect(video.sampleOption!.sampleMediaPreset).toBe('earth');
          const rows = (
            video.sampleOption!.dataset as {
              source: Array<Record<string, unknown>>;
            }
          ).source;
          expect(
            rows.every((row) => row.url === '' && row.status === null),
          ).toBe(true);
        }
        if (userInput.includes('任务工作台')) {
          const detail = all.find((c) => c.componentType === 'TablesBasic')!;
          expect(detail.option.intervalRows).toBe(true);
          expect(detail.option.dataDomain).toBe('patrol-task');
          const filter = all.find((c) => c.componentType === 'InputsSelect')!;
          expect(filter.option.filterScope).toBe('dashboard-patrol');
        }
      }
      expect(signatures.size).toBe(3);
    }
  });
});

describe('能源与事件业务组合的整页编译', () => {
  it.each(['生成能源成本与单耗分析页面', '生成事件处置进度指挥页面'])(
    '%s 多宽度与三候选完整、待接入无示例泄漏',
    (userInput) => {
      for (const width of userInput.includes('事件')
        ? [1000, 1440, 1800, 1920, 3200]
        : [1000, 1920, 3200]) {
        const signatures = new Set<string>();
        for (const variant of ['overview', 'analysis', 'operations'] as const) {
          const canvas = { width, height: 1080 },
            semantic = buildFallbackSemanticPlan(userInput, canvas),
            envelope = compileDashboardDraft({
              semantic,
              target: { ...target, canvas },
              userInput,
              source: 'fallback',
              designVariant: variant,
            });
          expect(envelope.draft.warnings).toEqual([]);
          signatures.add(designSignature(envelope));
          const leaves: typeof envelope.draft.components = [];
          const visit = (items: typeof leaves, w: number, h: number): void => {
            for (const item of items) {
              expect(item.attr.x).toBeGreaterThanOrEqual(0);
              expect(item.attr.y).toBeGreaterThanOrEqual(0);
              expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
              expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
              if (item.children) visit(item.children, item.attr.w, item.attr.h);
              else leaves.push(item);
            }
          };
          visit(envelope.draft.components, width, 1080);
          if (userInput.includes('能源')) {
            expect(leaves.map((item) => item.componentType)).toEqual(
              expect.arrayContaining([
                'Sankey',
                'BarLine',
                'TablesBasic',
                'ScreenMetricValue',
              ]),
            );
            const flow = leaves.find(
              (item) => item.componentType === 'Sankey',
            )!;
            for (const leaf of leaves.filter((item) =>
              [
                'Sankey',
                'BarLine',
                'TablesBasic',
                'ScreenMetricValue',
              ].includes(item.componentType),
            )) {
              expect(leaf.option.dataset).toBeNull();
              expect(leaf.sampleOption?.dataset).toEqual(
                flow.sampleOption!.dataset,
              );
            }
          } else {
            const feed = leaves.find(
                (item) => item.componentType === 'EventFeed',
              )!,
              detail = leaves.find(
                (item) => item.componentType === 'TablesBasic',
              )!;
            expect(feed.option.selectionMode).toBe('records');
            expect(detail.option.detailIdentity).toBe('record');
            expect(feed.option.dataset).toBeNull();
            expect(detail.option.dataset).toBeNull();
            expect(feed.sampleOption!.dataset).toEqual(
              detail.sampleOption!.dataset,
            );
            expect(leaves.map(item => item.componentType)).not.toContain('MapGIS2D');
            const video = leaves.find(item => item.componentType === 'VideoWall')!;
            expect(video.option.dataset).toBeNull();
            const entities = new Set((feed.sampleOption!.dataset as any).source.map((row: any) => row.entity));
            const cameras = (video.sampleOption!.dataset as any).source;
            expect(cameras.length).toBeGreaterThan(0);
            expect(
              cameras.every(
                (row: any) =>
                  entities.has(row.entity) &&
                  row.cameraEntity &&
                  row.channel &&
                  row.status === null,
              ),
            ).toBe(true);
            expect(
              new Set(cameras.map((row: any) => row.cameraEntity)).size,
            ).toBe(cameras.length);
            const visitTabs = (items: typeof leaves): void => {
              for (const item of items) {
                if (item.componentType === 'TabsContainer') {
                  const keys = new Set(
                    (item.option.tabs as Array<{ key: string }>).map(
                      (tab) => tab.key,
                    ),
                  );
                  expect(
                    item.children!.every((child) =>
                      keys.has(child.containerSlot!),
                    ),
                  ).toBe(true);
                  for (const child of item.children!) {
                    expect(child.attr.x + child.attr.w).toBeLessThanOrEqual(
                      item.attr.w - 24,
                    );
                    expect(child.attr.y + child.attr.h).toBeLessThanOrEqual(
                      item.attr.h - 68,
                    );
                  }
                }
                if (item.children) visitTabs(item.children);
              }
            };
            visitTabs(envelope.draft.components);
            expect(leaves.map((item) => item.componentType)).toEqual(
              expect.arrayContaining([
                'EventFeed',
                'SceneToolbar',
                'VideoWall',
                'TablesBasic',
              ]),
            );
          }
        }
        expect(signatures.size).toBe(3);
      }
    },
  );
});

describe('专业 BI 工作台的受控编排', () => {
  it.each(['overview', 'analysis', 'operations'] as const)(
    '%s 的七个页签都采用明确月份、时区和浅色标准控件',
    (designVariant) => {
      const userInput =
          '生成专业 BI 留存与指标分解工作台，统计2024年3月，纽约时区，浅色BI和标准密度',
        canvas = { width: 1920, height: 1080 };
      const semantic = buildFallbackSemanticPlan(userInput, canvas),
        envelope = compileDashboardDraft({
          semantic,
          target: { ...target, canvas },
          userInput,
          source: 'fallback',
          designVariant,
        });
      const flatten = (
        items: typeof envelope.draft.components,
      ): typeof envelope.draft.components =>
        items.flatMap((item) => [item, ...flatten(item.children || [])]);
      const dates = flatten(envelope.draft.components).filter(
        (item) => item.componentType === 'InputsDate',
      );
      const controls = flatten(envelope.draft.components).filter((item) =>
        ['InputsDate', 'InputsSelect', 'InputsButton'].includes(
          item.componentType,
        ),
      );
      expect(dates).toHaveLength(7);
      expect(controls).toHaveLength(28);
      for (const control of controls)
        for (const option of [control.option, control.sampleOption]) {
          expect(option).toMatchObject({
            themePreset: 'bi-light',
            density: 'standard',
          });
          expect(option?.bgColor).not.toBe('#14273d');
        }
      for (const date of dates)
        for (const option of [date.option, date.sampleOption]) {
          expect(option).toMatchObject({
            rangeMode: 'calendar',
            rangePreset: 'custom',
            timeZone: 'America/New_York',
            dataset: [
              Date.parse('2024-03-01T05:00:00Z'),
              Date.parse('2024-04-01T03:59:59.999Z'),
            ],
          });
        }
    },
  );

  it('整月不同对象数量的三候选保持既有草稿容量', () => {
    const input = '生成专业 BI 留存和指标分解分析工作台',
      base = buildFallbackSemanticPlan(input, target.canvas);
    for (let seed = 0; seed < 16; seed++)
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const envelope = compileDashboardDraft({
          semantic: { ...base, entityRef: `样例${seed}` },
          target,
          userInput: input,
          source: 'fallback',
          designVariant: variant,
          now: new Date('2026-10-31T12:00:00Z'),
        });
        expect(
          Buffer.byteLength(JSON.stringify(envelope), 'utf8'),
        ).toBeLessThanOrEqual(2 * 1024 * 1024);
      }
  });
  it('三宽度三候选保留七种分析及来源表，页签槽位和正文不越界', () => {
    const input = '生成专业 BI 留存和指标分解分析工作台';
    for (const width of [1000, 1920, 3200]) {
      const signatures = new Set<string>();
      for (const variant of ['overview', 'analysis', 'operations'] as const) {
        const canvas = { width, height: 1080 },
          semantic = buildFallbackSemanticPlan(input, canvas),
          envelope = compileDashboardDraft({
            semantic,
            target: { ...target, canvas },
            userInput: input,
            source: 'fallback',
            designVariant: variant,
          });
        expect(envelope.draft.design.archetype).toBe('bi-specialist');
        expect(envelope.draft.warnings).toEqual([]);
        signatures.add(designSignature(envelope));
        const all: typeof envelope.draft.components = [];
        const visit = (items: typeof all, w: number, h: number): void => {
          for (const item of items) {
            all.push(item);
            expect(item.attr.x).toBeGreaterThanOrEqual(0);
            expect(item.attr.y).toBeGreaterThanOrEqual(0);
            expect(item.attr.x + item.attr.w).toBeLessThanOrEqual(w);
            expect(item.attr.y + item.attr.h).toBeLessThanOrEqual(h);
            if (item.children)
              visit(
                item.children,
                item.attr.w - (item.componentType === 'TabsContainer' ? 24 : 0),
                item.attr.h - (item.componentType === 'TabsContainer' ? 68 : 0),
              );
          }
        };
        visit(envelope.draft.components, width, 1080);
        expect(all.map((item) => item.componentType)).toEqual(
          expect.arrayContaining([
            'Sunburst',
            'CalendarHeatmap',
            'ParallelCoordinates',
            'RangeBandChart',
            'CohortMatrix',
            'ContributionTree',
            'GanttChart',
          ]),
        );
        const tabs = all.find(
          (item) => item.componentType === 'TabsContainer',
        )!;
        expect(tabs.children).toHaveLength(7);
        for (const pane of tabs.children!) {
          expect(
            (tabs.option.tabs as any[]).some(
              (tab) => tab.key === pane.containerSlot,
            ),
          ).toBe(true);
          const chart = pane.children!.find(
              (item) =>
                ![
                  'InputsDate',
                  'InputsSelect',
                  'InputsButton',
                  'TablesBasic',
                ].includes(item.componentType),
            )!,
            table = pane.children!.find(
              (item) => item.componentType === 'TablesBasic',
            )!;
          expect(chart.option.dataset).toBeNull();
          expect(chart.sampleOption!.dataset).toEqual(
            table.sampleOption!.dataset,
          );
        }
      }
      expect(signatures.size).toBe(3);
    }
  });
  it('明确专业图表意图不被旧 BI 配方覆盖', () => {
    for (const name of [
      '旭日图',
      '日历热力图',
      '平行坐标',
      '区间带',
      '留存队列',
      '指标分解树',
      '甘特图',
      '任务计划与资源排程',
    ]) {
      const plan = normalizeSemanticPlan({
        archetype: 'bi-analysis',
        modules: [{ kind: 'pivot', title: '旧透视', metrics: [] }],
      })!;
      expect(
        finalizeSemanticPlan(`生成${name}分析页面`, plan, target.canvas)
          .archetype,
      ).toBe('bi-specialist');
    }
  });
});
