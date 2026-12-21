import { AgentDashboardDraftPlannerService } from './agent-dashboard-draft-planner.service';
import { AgentRunScope } from './agent.types';
import { AgentToolCatalogService } from './agent-tool-catalog.service';
import { getLayoutLibrary, retrieveLayouts, resolveLayoutRequest } from './dashboard/layout-library';
import type { DashboardDesign } from './dashboard/design/types';
import { prepareDesignBrief } from './dashboard/design/brief';
import { resolveSceneControl } from '@w3d/contracts';
import { buildPageSceneRecipe, createSceneDesignPlan, PAGE_CREATION_INTENT, SCENE_DESIGN_INTENT } from './scene/design';
import { sceneBlueprintCatalog } from './scene/catalog';

import type { DashboardDraftEnvelope, DashboardDraftComponent } from './dashboard/dashboard-layout-compiler';

describe('页面生成问询与多方案', () => {
  const planner = new AgentDashboardDraftPlannerService(
    { isConfigured: () => false } as never,
    {} as never,
    new AgentToolCatalogService(),
  );
  const base = {
    scope: AgentRunScope.CHART,
    projectId: 'project',
    pageUid: 'page',
    existingComponentCount: 0,
    visionDataUrls: [],
    canvas: { width: 1920, height: 1080 },
  };
  const designOf = (
    plan: Awaited<ReturnType<typeof planner.createDesignPlan>>,
  ) => plan.steps[0].input.design as unknown as DashboardDesign;
  it('继续调整布局时接受已确认的答案回放，拒绝暗改旧答案', async () => {
    const initial = designOf(await planner.createDesignPlan({ ...base, userInput: '生成页面设计方案' }));
    const previous: DashboardDesign = { ...initial, brief: { ...initial.brief, answers: { focus: '消防', layout: 'standard' } },
      questions: [{ key: 'layoutFreedom', title: '是否允许重新排版？', type: 'single', required: true, defaultValue: 'allow', options: [{ label: '允许', value: 'allow' }] }] };
    const continuation = { runId: 'review', answers: { focus: '消防', layout: 'standard', layoutFreedom: 'allow' } };
    expect(prepareDesignBrief('继续生成', previous, continuation).brief.answers).toMatchObject(continuation.answers);
    expect(() => prepareDesignBrief('继续生成', previous, { ...continuation, answers: { focus: '其他' } })).toThrow('focus');
  });
  const confirmed = async (text: string) => {
    const first = designOf(
      await planner.createDesignPlan({ ...base, userInput: text }),
    );
    const answers = Object.fromEntries(
      first.questions.map((question) => [
        question.key,
        question.defaultValue || '生产主管查看产量和能耗',
      ]),
    );
    return designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '按需求生成方案' },
        { runId: 'parent', answers },
        first,
      ),
    );
  };
  it('真实规划入口区分业务标题与配色，续改标题仍保留示例数据', async () => {
    const agentChatText = jest.fn()
      .mockResolvedValueOnce(JSON.stringify({ title: '经营总览', theme: 'industrial-blue', entityRef: '', archetype: 'business-overview', modules: [{ kind: 'title', title: '经营总览' }, { kind: 'trend', title: '业务趋势' }] }))
      .mockResolvedValueOnce(JSON.stringify({ title: '经营指标复核', entityRef: '', archetype: 'business-overview', modules: [{ kind: 'title', title: '经营指标复核' }, { kind: 'trend', title: '业务趋势' }] }));
    const active = new AgentDashboardDraftPlannerService(
      { isConfigured: () => true, agentChatText } as never,
      { executeWithPolicy: (operation: () => Promise<unknown>) => operation() } as never,
      new AgentToolCatalogService(),
    );
    const first = designOf(await active.createDesignPlan({ ...base, userInput: '创建二维经营总览页面，1920x1080，三套方案，深蓝工业风和紧凑密度' }));
    const answers = Object.fromEntries(first.questions.map(question => [question.key, question.defaultValue]));
    const initial = designOf(await active.createDesignPlan({ ...base, userInput: '按需求生成方案' }, { runId: 'first', answers }, first));
    expect(initial.semanticSource).toBe('ai');
    expect(initial.semantic!.theme).toBe('经营总览');
    expect(initial.semantic!.entityRef).toBe('');
    const changed = designOf(await active.createDesignPlan({ ...base, userInput: '标题改为经营指标复核' }, { runId: 'initial', answers: {} }, initial));
    expect(changed.semantic!.theme).toBe('经营指标复核');
    expect(agentChatText).toHaveBeenCalledTimes(2);
    const previousHint = agentChatText.mock.calls[1][0].split('上一轮业务要求')[1];
    expect(previousHint).toContain('"title":"经营总览"');
    expect(previousHint).not.toContain('"theme":');
    const data = (nodes: DashboardDraftComponent[]): Array<{ key: string; dataset: unknown; value: unknown }> => nodes.flatMap(node => [{ key: node.key, dataset: node.sampleOption?.dataset, value: node.sampleOption?.value }, ...data(node.children || [])]).sort((left, right) => left.key.localeCompare(right.key));
    expect(JSON.stringify(changed.candidates.map(candidate => data(candidate.envelope.draft.components))) === JSON.stringify(initial.candidates.map(candidate => data(candidate.envelope.draft.components)))).toBe(true);
    const recolored = designOf(await active.createDesignPlan({ ...base, userInput: '配色改成青绿' }, { runId: 'changed', answers: {} }, changed));
    expect(agentChatText).toHaveBeenCalledTimes(2);
    expect(recolored.phase).toBe('proposals');
    expect(recolored.candidates).toHaveLength(3);
    expect(recolored.semantic!.theme).toBe('经营指标复核');
    expect(recolored.candidates.every(candidate => candidate.envelope.draft.components.find(node => node.componentType === 'ScreenMainTitle')!.option.title === '经营指标复核')).toBe(true);
    expect(recolored.candidates.every(candidate => candidate.envelope.draft.design.visualPreset === 'command-teal')).toBe(true);
    expect(JSON.stringify(recolored.candidates.map(candidate => data(candidate.envelope.draft.components))) === JSON.stringify(changed.candidates.map(candidate => data(candidate.envelope.draft.components)))).toBe(true);
  });
  it('明确月份与浅色标准密度贯穿规划和局部续改，不重新请求模型', async () => {
    const agentChatText = jest.fn().mockResolvedValue(JSON.stringify({ title: '经营数据总览', archetype: 'business-overview', modules: [{ kind: 'title' }] }));
    const active = new AgentDashboardDraftPlannerService(
      { isConfigured: () => true, agentChatText } as never,
      { executeWithPolicy: (operation: () => Promise<unknown>) => operation() } as never,
      new AgentToolCatalogService(),
    );
    const first = designOf(await active.createDesignPlan({ ...base, userInput: '生成二维经营数据总览，统计2024年3月，纽约时区，1920×1080，三套方案，浅色 BI 和标准密度' }));
    const initial = designOf(await active.createDesignPlan({ ...base, userInput: '按以上需求生成' }, { runId: 'initial', answers: Object.fromEntries(first.questions.map(question => [question.key, question.defaultValue])) }, first));
    const nodes = (items: DashboardDraftComponent[]): DashboardDraftComponent[] => items.flatMap(node => [node, ...nodes(node.children || [])]);
    const dates = (value: DashboardDesign) => value.candidates.map(candidate => nodes(candidate.envelope.draft.components).find(node => node.componentType === 'InputsDate')!.option);
    expect(initial.semantic).toMatchObject({ period: { kind: 'calendar-month', year: 2024, month: 3 }, periodExplicit: true, timeZone: 'America/New_York', visualPreset: 'bi-light', density: 'balanced' });
    expect(initial.candidates).toHaveLength(3);
    expect(dates(initial).every(option => option.timeZone === 'America/New_York' && (option.dataset as number[])[0] === Date.parse('2024-03-01T05:00:00Z'))).toBe(true);
    const recolored = designOf(await active.createDesignPlan({ ...base, userInput: '配色改为黑青绿' }, { runId: 'recolor', answers: {} }, initial));
    expect(recolored.phase).toBe('proposals');
    expect(recolored.semantic).toMatchObject({ period: initial.semantic!.period, timeZone: 'America/New_York', visualPreset: 'command-teal', density: 'balanced' });
    expect(recolored.candidates.every(candidate => candidate.envelope.draft.background === '#061a1d' && candidate.envelope.draft.period.label === '2024-03-01 ~ 2024-03-31')).toBe(true);
    const spaced = designOf(await active.createDesignPlan({ ...base, userInput: '改为宽松密度' }, { runId: 'density', answers: {} }, recolored));
    expect(spaced.phase).toBe('proposals');
    expect(spaced.semantic!.density).toBe('comfortable');
    expect(spaced.candidates.every(candidate => candidate.envelope.draft.design.density === 'comfortable' && candidate.envelope.draft.warnings.length === 0)).toBe(true);
    expect(spaced.candidates[0].envelope.draft.components.map(node => node.attr)).not.toEqual(recolored.candidates[0].envelope.draft.components.map(node => node.attr));
    const changedPeriod = designOf(await active.createDesignPlan({ ...base, userInput: '统计月份改为2024年4月，配色改为浅色 BI' }, { runId: 'period', answers: {} }, spaced));
    expect(changedPeriod.phase).toBe('proposals');
    expect(changedPeriod.candidates.every(candidate => candidate.envelope.draft.period.label === '2024-04-01 ~ 2024-04-30' && candidate.envelope.draft.background === '#f3f6fa' && candidate.envelope.draft.design.density === 'comfortable')).toBe(true);
    expect(dates(changedPeriod).every(option => (option.dataset as number[])[0] === Date.parse('2024-04-01T04:00:00Z') && option.themePreset === 'bi-light')).toBe(true);
    expect(agentChatText).toHaveBeenCalledTimes(1);
  });
  it('月份歧义在调用模型前要求明确，不猜测默认月份', async () => {
    await expect(planner.createDesignPlan({ ...base, userInput: '生成二维经营数据总览，统计2024年3月和2024年4月' })).rejects.toThrow('请明确默认统计月份');
  });
  it('保留可变趋势版式时更新周期、背景和密度元数据', async () => {
    const initial = await confirmed('创建生产BI页面，统计2024年3月，浅色 BI 和标准密度');
    const next = designOf(await planner.createDesignPlan({ ...base, userInput: '保留 B 布局，统计月份改为2024年4月，配色改为黑青绿，宽松密度' }, { runId: 'parent', answers: {}, candidateKey: 'B' }, initial));
    expect(next.phase).toBe('proposals');
    expect(next.candidates.length).toBeGreaterThanOrEqual(2);
    next.candidates.forEach(candidate => {
      expect(candidate.envelope.draft.period.label).toBe('2024-04-01 ~ 2024-04-30');
      expect(candidate.envelope.draft.background).toBe('#061a1d');
      expect(candidate.envelope.draft.design).toMatchObject({ visualPreset: 'command-teal', density: 'comfortable' });
      expect(candidate.envelope.draft.warnings).toEqual([]);
    });
  });
  it.each([
    '生成二维质量分析页面，不使用示例数据',
    '生成二维质量分析页面，不要使用示例数据',
    '生成二维质量分析页面，不启用示例数据',
    '生成二维质量分析页面，不要生成模拟数据',
    '生成二维质量分析页面，无需模拟数据',
    '生成二维质量分析页面，不再使用任何模拟数据',
    '生成二维质量分析页面，不使用示例或模拟数据',
    '生成二维质量分析页面，不需要示例数据',
  ])('否定示例数据不启用示例模式：%s', async (userInput) => {
    expect(designOf(await planner.createDesignPlan({ ...base, userInput })).brief.dataMode).toBe('pending');
  });
  it.each([
    '生成二维质量分析页面，使用示例数据',
    '生成二维质量分析页面，生成模拟数据',
    '生成二维质量分析页面，不使用示例数据，但为预览生成模拟数据',
  ])('独立的肯定示例要求仍启用示例模式：%s', async (userInput) => {
    expect(designOf(await planner.createDesignPlan({ ...base, userInput })).brief.dataMode).toBe('sample');
  });
  it.each([
    ['生成多维 BI 分析页面', 'bi-analysis'],
    ['生成设备数字孪生驾驶舱', 'equipment-twin'],
  ])('规划器将 %s 接入筛选区块与受控页面草稿', async (userInput, archetype) => {
    const plan = await planner.createPlan({ ...base, userInput, hasExistingScene: archetype === 'equipment-twin', existingComponentCount: archetype === 'equipment-twin' ? 1 : 0, contentFingerprint: 'a'.repeat(64) });
    const step = plan.steps.find(item => item.toolName === 'chart.fill_dashboard_draft')!;
    expect(step).toBeDefined();
    const { draft } = step.input as unknown as DashboardDraftEnvelope;
    expect(draft.design.archetype).toBe(archetype);
    expect(draft.defaultDataMode).toBe('pending');
    const flatten = (items: DashboardDraftComponent[]): DashboardDraftComponent[] => items.flatMap(item => [item, ...flatten(item.children || [])]);
    const components = flatten(draft.components);
    const bar = components.find(item => item.componentType === 'Container' && item.name === '全局筛选栏')!;
    expect(bar.children?.map(item => item.componentType)).toEqual(['InputsDate','InputsSelect','InputsSelect','InputsButton']);
    expect(draft.warnings.filter(item => /空间不足|已略过/.test(item))).toEqual([]);
  });

  it('专业 BI 从规划器进入真实草稿入口，保留七个分析页签',async()=>{
    const plan=await planner.createPlan({...base,userInput:'生成专业 BI 留存队列与指标分解工作台'});
    const step=plan.steps.find(item=>item.toolName==='chart.fill_dashboard_draft')!,envelope=step.input as unknown as DashboardDraftEnvelope;
    const all=(items:DashboardDraftComponent[]):DashboardDraftComponent[]=>items.flatMap(item=>[item,...all(item.children||[])]);
    expect(envelope.draft.design.archetype).toBe('bi-specialist');expect(all(envelope.draft.components).find(item=>item.componentType==='TabsContainer')!.children).toHaveLength(7);
    expect(()=>new AgentToolCatalogService().validateInput(new AgentToolCatalogService().resolve(AgentRunScope.CHART,'fill_dashboard_draft'),step.input)).not.toThrow();
  });

  it.each([
    ['生成二维电子围栏观测工作台', 'geofence-monitoring'],
    ['生成二维工艺流程页面', 'process-monitoring'],
    ['复用已有三维场景生成电子围栏数字孪生驾驶舱', 'geofence-twin'],
    ['复用已有三维场景生成工艺设备数字孪生驾驶舱', 'process-twin'],
  ])('明确工程业务不重复询问目标：%s', async (userInput, archetype) => {
    const first = designOf(await planner.createDesignPlan({ ...base, userInput }));
    expect(first.questions.some(question => question.key === 'focus')).toBe(false);
    const result = await confirmed(userInput);
    expect(result.phase).toBe('proposals');
    expect(result.semantic!.archetype).toBe(archetype);
    expect(result.candidates).toHaveLength(3);
  });

  it.each([
    '生成二维电子围栏观测工作台，保留已有区域、规则、观测和数据绑定',
    '生成二维工艺流程工作台，保留已有工程图、端口和数据绑定',
    '生成应急指挥工作台，保留已有地图和视频绑定',
    '生成巡检工作台，保留已有任务和场景绑定',
  ])('带保留绑定约束的工作台创建仍走受控入口：%s', text => {
    expect(planner.matches(AgentRunScope.CHART, text)).toBe(true);
    expect(planner.matches(AgentRunScope.W3D, text)).toBe(false);
  });
  it('工作台的局部修改不被整页入口接管', () => {
    expect(planner.matches(AgentRunScope.CHART, '修改围栏工作台中事件组件的 timeZone，保留数据绑定')).toBe(false);
  });
  it.each([
    '只修改 GeofencePanel 的 heading；保留数据、规则、请求、场景映射和其它字段',
    '修改工艺组件标题，保留已有三维场景',
    '修改组件标题并保持场景映射不变',
  ])('局部修改后的场景保留约束不生成三维蓝图：%s', text => {
    expect(SCENE_DESIGN_INTENT.test(text)).toBe(false);
  });
  it.each(['给当前页面补充三维场景', '修改已有场景功能', '保留页面标题，并添加摄像头点位'])('明确场景动作仍接管：%s', text => {
    expect(SCENE_DESIGN_INTENT.test(text)).toBe(true);
  });
  it('场景工作台仍被标记为整页创建', () => {
    expect(PAGE_CREATION_INTENT.test('生成工艺数字孪生工作台，保留已有场景')).toBe(true);
  });

  it('简短提示词最多问三项，问询是无写入的正常 DRAFT 阶段', async () => {
    const plan = await planner.createDesignPlan({
      ...base,
      userInput: '创建一个大屏',
    });
    const design = designOf(plan);
    expect(design.phase).toBe('questions');
    expect(design.questions.map((question) => question.key)).toEqual([
      'focus',
      'layout',
    ]);
    expect(plan.steps[0]).toMatchObject({
      toolName: 'chart.design_dashboard',
      riskLevel: 'DRAFT',
      requiresConfirmation: false,
    });
  });
  it.each([
    '创建生产BI页面',
    '创建多维 BI 分析页面',
    '创建二维设备监控大屏',
    '创建厂区三维能耗驾驶舱',
    '参考极简风格创建生产BI页面',
    '参考深海风格创建设备监控大屏',
    '参考中控中心大屏风格创建3840x1080超宽生产大屏',
  ])('%s：三套不同版式保留相同模块与时间口径', async (text) => {
    const design = await confirmed(text);
    expect(design.phase).toBe('proposals');
    expect(design.candidates).toHaveLength(3);
    const layouts = design.candidates.map((candidate) =>
      JSON.stringify(
        candidate.envelope.draft.components.map((component) => [
          component.name,
          component.attr,
        ]),
      ),
    );
    expect(new Set(layouts).size).toBe(3);
    const modules = design.candidates.map((candidate) =>
      candidate.envelope.draft.modules.map((module) => module.title).sort(),
    );
    expect(modules[1]).toEqual(modules[0]);
    expect(modules[2]).toEqual(modules[0]);
    expect(
      design.candidates.every(
        (candidate) =>
          candidate.envelope.draft.period.start ===
          design.candidates[0].envelope.draft.period.start,
      ),
    ).toBe(true);
    expect(
      design.candidates.every(
        (candidate) =>
          !candidate.envelope.draft.warnings.some((warning) =>
            /空间不足|已略过/.test(warning),
          ),
      ),
    ).toBe(true);
  });
  it('原版复刻先问允许变化的范围，不直接用换色凑方案', async () => {
    const first = designOf(
      await planner.createDesignPlan({
        ...base,
        userInput: '生成生产总览页面，不改布局',
      }),
    );
    expect(first.phase).toBe('questions');
    expect(
      first.questions.some(
        (question) => question.key === 'variation' || question.key === 'source',
      ),
    ).toBe(true);
    expect(first.candidates).toHaveLength(0);
  });
  it('仅展示两套时仍生成不同版式', async () => {
    const design = await confirmed('创建生产BI页面，提供两套方案');
    expect(design.candidates).toHaveLength(2);
  });
  it('不接受客户端凭空指定问题或模板', async () => {
    const first = designOf(
      await planner.createDesignPlan({ ...base, userInput: '创建生产BI页面' }),
    );
    await expect(
      planner.createDesignPlan(
        { ...base, userInput: '生成' },
        { runId: 'parent', answers: { source: 'fake' } },
        first,
      ),
    ).rejects.toThrow('回答无效');
  });
  it('保留 B 布局的下一轮仍提供 2–3 套图表形态，并继承上一轮数据时间', async () => {
    const previous = await confirmed('创建生产BI页面');
    const next = designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '保留B布局，用A配色' },
        { runId: 'parent', answers: {}, candidateKey: 'B' },
        previous,
      ),
    );
    expect(next.phase).toBe('proposals');
    expect(next.candidates.length).toBeGreaterThanOrEqual(2);
    const geometry = (design: DashboardDesign['candidates'][number]) =>
      design.envelope.draft.components.map((component) => component.attr);
    next.candidates.forEach((candidate) => {
      expect(geometry(candidate)).toEqual(geometry(previous.candidates[1]));
      expect(candidate.envelope.draft.period).toEqual(
        previous.candidates[1].envelope.draft.period,
      );
    });
    const datasets = (candidate: DashboardDesign['candidates'][number]) => {
      const visit = (
        items: typeof candidate.envelope.draft.components,
      ): unknown[] =>
        items.flatMap((item) => [
          [item.key, item.sampleOption?.dataset],
          ...visit(item.children || []),
        ]);
      return visit(candidate.envelope.draft.components).sort(
        (left: any, right: any) =>
          String(left[0]).localeCompare(String(right[0])),
      );
    };
    expect(datasets(next.candidates[1])).toEqual(datasets(next.candidates[0]));
    expect(datasets(next.candidates[2])).toEqual(datasets(next.candidates[0]));
    const again = designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '保留A布局，改成青绿色' },
        { runId: 'second', answers: {}, candidateKey: 'A' },
        next,
      ),
    );
    expect(again.phase).toBe('proposals');
    again.candidates.forEach((candidate) => {
      expect(geometry(candidate)).toEqual(geometry(previous.candidates[1]));
      expect(candidate.envelope.draft.design.visualPreset).toBe('command-teal');
    });
    expect(
      again.candidates.every(
        (candidate) => candidate.envelope.draft.source === 'fallback',
      ),
    ).toBe(true);
  });
  it('页面内容变化后先重新核对，回答后使用最新目标指纹', async () => {
    const previous = await confirmed('创建生产BI页面');
    const changed = {
      ...base,
      existingComponentCount: 1,
      contentFingerprint: 'f'.repeat(64),
      userInput: '重新生成方案',
    };
    const question = designOf(
      await planner.createDesignPlan(
        changed,
        { runId: 'parent', answers: {} },
        previous,
      ),
    );
    expect(question.phase).toBe('questions');
    expect(question.questions[0].key).toBe('currentPage');
    const next = designOf(
      await planner.createDesignPlan(
        changed,
        { runId: 'question', answers: { currentPage: 'continue' } },
        question,
      ),
    );
    expect(next.phase).toBe('proposals');
    expect(
      next.candidates.every(
        (candidate) =>
          candidate.envelope.target.baseContentHash ===
          changed.contentFingerprint,
      ),
    ).toBe(true);
  });
  it('无效画布先问询，采用有效回答后再生成', async () => {
    const first = designOf(
      await planner.createDesignPlan({
        ...base,
        userInput: '创建500x500的生产BI页面',
      }),
    );
    expect(first.phase).toBe('questions');
    expect(first.questions[0].key).toBe('canvas');
    const next = designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '生成' },
        { runId: 'parent', answers: { canvas: '2560x1440' } },
        first,
      ),
    );
    expect(next.phase).toBe('proposals');
    expect(next.target.canvas).toEqual({ width: 2560, height: 1440 });
    expect(next.target.baseCanvas).toEqual(base.canvas);
  });
  it('输出尺寸已指定时，当前画布的后续变化仍要求重新核对', async () => {
    const previous = await confirmed('创建2560x1440生产BI页面');
    const question = designOf(
      await planner.createDesignPlan(
        {
          ...base,
          canvas: { width: 2000, height: 1080 },
          userInput: '重新生成方案',
        },
        { runId: 'parent', answers: {} },
        previous,
      ),
    );
    expect(question.questions[0].key).toBe('currentPage');
    expect(question.target.canvas).toEqual({ width: 2560, height: 1440 });
    expect(question.target.baseCanvas).toEqual({ width: 2000, height: 1080 });
  });
  it('业务变更失败继续问询，并保留上一轮语义及本轮要求供重试', async () => {
    const previous = await confirmed('创建生产BI页面');
    const question = designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '添加成本指标' },
        { runId: 'parent', answers: {} },
        previous,
      ),
    );
    expect(question.phase).toBe('questions');
    expect(question.questions[0].key).toBe('retrySemantic');
    expect(question.semantic).toEqual(previous.semantic);
    const retry = designOf(
      await planner.createDesignPlan(
        { ...base, userInput: '重试' },
        { runId: 'question', answers: { retrySemantic: 'retry' } },
        question,
      ),
    );
    expect(retry.phase).toBe('questions');
    expect(retry.brief.effectiveInput).toContain('添加成本指标');
  });
});

describe('驾驶舱规划路由', () => {
  const service = new AgentDashboardDraftPlannerService(
    {} as never,
    {} as never,
    {} as never,
  );

  it.each([
    '给驾驶舱补模拟数据',
    '为当前大屏生成模拟数据',
    '调整驾驶舱的局部风格',
    '把驾驶舱标题改成青绿',
    '给看板接入数据源',
    '修改大屏字号',
    '当前有哪些页面',
    '列出模板页面',
    '查看报表',
    '寻找高铁站数字孪生项目进行学习',
    '修改数字孪生项目的标题',
    '修改当前经营数据总览的颜色',
    '为经营总览生成模拟数据',
    '生成名为经营总览的组件',
  ])('局部修改不触发整页重建：%s', (text) => {
    expect(service.matches(AgentRunScope.CHART, text)).toBe(false);
  });

  it.each([
    '创建一个青绿风格设备大屏',
    '重新生成驾驶舱，使用示例数据',
    '做一个厂区三维驾驶舱',
    '需要生成高铁站数字孪生项目 需要有三维模型',
    '新建车站孪生工程',
    '生成一个二维经营数据总览，统计默认周期为2024年3月，浅色 BI 和标准密度',
    '创建运营总览',
    '制作设备数据总览，补充三维场景',
  ])('创建意图仍接管：%s', (text) => {
    expect(service.matches(AgentRunScope.CHART, text)).toBe(true);
    expect(service.matches(AgentRunScope.W3D, text)).toBe(false);
  });
  it('明确总览创建同时标记为整页意图，后续场景用语不改变入口', () => {
    expect(PAGE_CREATION_INTENT.test('制作设备数据总览，补充三维场景')).toBe(true);
  });
  it('数字孪生项目带三维场景要求时仍生成整页，不误入工业蓝图选择', () => {
    const text = '生成高铁站数字孪生项目，需要有三维场景';
    expect(PAGE_CREATION_INTENT.test(text)).toBe(true);
    expect(buildPageSceneRecipe(text, 'page')).toBeUndefined();
    expect(retrieveLayouts(text).every(page => page.category === 'digital-twin')).toBe(true);
  });
});

describe('未安装模板和场景蓝图', () => {
  it('不引用示例页面或模型', () => {
    expect(getLayoutLibrary().pages).toEqual([]);
    expect(resolveLayoutRequest('参考深海风格创建生产报表')).toBeNull();
    expect(sceneBlueprintCatalog()).toEqual([]);
    expect(buildPageSceneRecipe('创建工业三维驾驶舱', 'page')).toBeUndefined();
  });
  it('生成场景功能时引导用户导入自己的模型', () => {
    const input = { projectId: 'project', pageUid: 'page', userInput: '创建三维场景', existingComponentCount: 0 };
    expect(() => createSceneDesignPlan(input, new AgentToolCatalogService())).toThrow('尚未配置场景蓝图');
  });
  it.each([['开始巡游', 'start'], ['暂停巡游', 'pause'], ['继续巡游', 'resume'], ['停止巡游', 'stop'], ['开启漫游', 'activate'], ['退出漫游', 'deactivate']])('运行命令使用确定性语义解析：%s', (text, method) => {
    expect(resolveSceneControl(text)?.method).toBe(method);
    expect(resolveSceneControl('生成巡游功能')).toBeNull();
    expect(resolveSceneControl('创建三维场景并开始巡游')).toBeNull();
  });
});
