import { ConflictException } from '@nestjs/common';
import { AgentDraftPlannerService } from './agent-draft-planner.service';
import { AgentDataBindingDraftPlannerService } from './agent-data-binding-draft-planner.service';
import { AgentRunScope, AgentRunStatus, type AgentPlanDefinition } from './agent.types';
import { CreateAgentRunDto } from './dto/agent-run.dto';
import { AgentToolCatalogService } from './agent-tool-catalog.service';
import { MessageLogService } from './harness/session/message-log.service';
import { lookupComponentKnowledge, publicComponentEntries } from '../component-catalog/catalog';

/**
 * 规划入口的项目版本校验。
 *
 * 客户端会把项目草稿版本冻结进计划（步骤 `baseRevision`、驾驶舱信封 `baseProjectRevision`）。
 * 版本在别处推进过之后再规划，计划里的每一步写入都注定被服务端的 CAS 拒绝，用户却要等到
 * 「预览 → 应用」才看到 409。这组用例锁住「版本过期要在规划前失败，并回传当前版本」。
 */
describe('数据绑定意图与局部编辑的边界', () => {
  const planner = new AgentDataBindingDraftPlannerService(
    {} as never,
    {} as never,
    {} as never,
  );

  it.each([
    '把当前选中的楼层设备平面组件标题改为“楼层设备分布”，只改这个标题，保留已有数据绑定、实体联动组、场景引用和布局。',
    '保持现有的数据绑定不变，把标题改成设备总览',
    '沿用原有字段映射，修改组件标题',
    '不要修改数据绑定，只调整标题',
    '不改数据绑定，只调整标题',
    '别改字段映射，只修改标题',
    '保留 当前的 数据绑定，只改标题',
    '数据绑定保持不变，只改标题',
    '字段映射原样保留，修改标题',
    '接口绑定别动，只调整标题',
    '生成三套质量分布分析页面，保留当前页的数据绑定和字段口径。使用当前页已有的直方图、箱线图和明细表真实来源，不启用示例数据。',
    '生成页面，保留本页原来的数据绑定和字段口径',
    '生成页面并保留当前页的数据绑定和字段口径',
    '保留“并联设备”的数据绑定，修改布局',
    '保留再生能源组件的数据绑定，只调整布局',
    '保持选中组件中的原有字段映射不变',
    '数据绑定在当前页保持不变，生成新的版式',
    '组件数据绑定对当前组件原样保留',
    '不要自动匹配接口字段，只改布局',
    '无需配置新的字段映射',
    '生成页面，不需要当前组件的数据绑定',
    '不要重新配置数据绑定，保留布局',
    '生成一页概览，字段说明无需改变',
    '生成页面并保持现有数据绑定；字段口径不变',
    '沿用这个组件之前的数据绑定，改为深色主题',
    '将组件「统计能耗分配」的业务标题改为「统计能耗分配（核验）」，只修改这个组件的标题，保留数据绑定、请求、字段映射及其他组件。',
    '只改标题，保留数据绑定、字段映射和布局',
    '保持原有数据绑定和接口字段映射不变',
    '不要修改数据绑定、接口字段映射，只调整标题',
    '沿用数据绑定、现有请求及字段映射，更新配色',
    '数据绑定、请求和字段映射原样保留，只改标题',
    '生成页面，保留数据绑定和字段映射，不需要新的绑定',
    '只将日期组件「筛选时间」的 rangeComparison 改为 previousPeriod，只修改这一个配置字段；保留当前已选日期、timeZone、rangePreset、rangeMode、数据绑定、请求、字段映射、其它选项和其它组件。',
    '只修改组件的配置字段 themePreset，保留数据绑定和字段映射',
    '把 rangeMode 改为 calendar，不改变数据字段映射',
    '只修改 GeofencePanel 的标题，保留数据、规则、请求、场景映射和其它字段。',
    '只修改 ProcessDiagram 的 heading，保留原始数据、节点端口、规则和场景映射。',
  ])('保留或否定表达不触发数据绑定：%s', (input) => {
    expect(planner.matches(AgentRunScope.CHART, input)).toBe(false);
    expect(planner.matches(AgentRunScope.PAGE, input)).toBe(false);
  });

  it.each([
    '自动匹配接口字段',
    '自动匹配字段',
    '配置接口字段',
    'AI 建议数据字段',
    '生成数据字段绑定',
    '保留已有数据绑定，再匹配新的接口字段',
    '数据绑定保持不变，为另一个组件配置字段映射',
    '保留当前页数据绑定，再匹配新的接口字段',
    '保留布局并重新配置字段映射',
    '保留布局同时匹配接口字段',
    '保留当前页的数据绑定，但是给另一组件配置新的字段映射',
    '不要自动匹配字段，给A配置接口字段映射',
    '字段映射原样保留并为另一个图表生成数据字段绑定',
    '保留页面布局另外自动匹配接口字段',
    '不要保留旧数据绑定，重新匹配接口字段',
    '保留当前页的数据绑定和字段口径，再为新表格配置字段映射',
    '保留数据绑定、请求和字段映射，再为B配置新的接口字段映射',
    '保留数据绑定并修改字段映射',
    '保留数据绑定但字段映射需要重新配置',
    '保留数据绑定及字段映射，同时给新组件匹配接口字段',
    '保留数据绑定和字段映射，生成另一组件的数据字段绑定',
    '只改标题，保留数据、规则、请求和场景映射，并重新匹配数据字段',
  ])('仍识别明确的绑定动作：%s', (input) => {
    expect(planner.matches(AgentRunScope.CHART, input)).toBe(true);
    expect(planner.matches(AgentRunScope.PAGE, input)).toBe(true);
    expect(planner.matches(AgentRunScope.W3D, input)).toBe(false);
  });
});

describe('AgentDraftPlannerService 规划入口版本校验', () => {
  const USER_ID = 'user-1';
  const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
  const PAGE_UID = 'page-1';

  const createService = (options: {
    draftRevision: number;
    canEdit?: boolean;
    created?: boolean;
    runStatus?: AgentRunStatus;
    /** 幂等键是否已被使用（true = 这是重放，不做版本校验） */
    replay?: boolean;
  }) => {
    const project = {
      id: PROJECT_ID,
      userId: USER_ID,
      draftRevision: options.draftRevision,
      config: { pages: [{ pageUid: PAGE_UID }] },
    };
    const run = {
      id: '22222222-2222-4222-8222-222222222222',
      status: options.runStatus ?? AgentRunStatus.CREATED,
      conversationId: null,
    };

    const runService = {
      existsByClientRequest: jest
        .fn()
        .mockResolvedValue(options.replay ?? false),
      createOrGet: jest
        .fn()
        .mockResolvedValue({ run, created: options.created ?? true }),
      startPlanning: jest.fn().mockResolvedValue({ run, started: false }),
    };
    const projectsService = {
      findOneAccessibleByUser: jest.fn().mockResolvedValue(project),
      canEditProject: jest.fn().mockReturnValue(options.canEdit ?? true),
    };

    const service = new AgentDraftPlannerService(
      runService as never,
      { plan: jest.fn() } as never,
      projectsService as never,
      {
        getReadyForRun: jest.fn().mockResolvedValue([]),
        bindToRun: jest.fn().mockResolvedValue(undefined),
      } as never,
      { assertOwned: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    return { service, runService, projectsService };
  };

  const buildDto = (
    overrides: Partial<CreateAgentRunDto> = {},
  ): CreateAgentRunDto =>
    ({
      clientRequestId: '33333333-3333-4333-8333-333333333333',
      input: '生成一个驾驶舱',
      scope: AgentRunScope.CHART,
      projectId: PROJECT_ID,
      pageUid: PAGE_UID,
      ...overrides,
    }) as CreateAgentRunDto;

  it.each([
    [AgentRunScope.CHART, 'PivotTable', 'id'],
    [AgentRunScope.PAGE, 'Sunburst', 'componentId'],
    [AgentRunScope.CHART, 'ContributionTree', 'targetId'],
    [AgentRunScope.PAGE, 'CohortMatrix', 'id'],
  ])('按真实 %s 实例的 %s 描述归一化标题别名（%s）', (scope, type, idField) => {
    const { service } = createService({ draftRevision: 7 });
    Object.assign(service, { toolCatalog: new AgentToolCatalogService() });
    const provider = {
      message: '修改业务标题',
      actions: [
        {
          type: 'update_component',
          params: {
            [idField]: 'actual',
            config: { title: '新标题', density: 'standard' },
          },
        },
      ],
    };
    const before = JSON.stringify(provider);
    const plan = (service as any).normalizeDraftPlan(scope, provider, [
      { id: 'actual', type },
    ]);
    expect(plan.steps[0].input).toEqual({
      [idField]: 'actual',
      config: { heading: '新标题', density: 'standard' },
    });
    expect(plan.steps[0].toolName).toBe(
      `${scope.toLowerCase()}.update_component`,
    );
    expect(JSON.stringify(provider)).toBe(before);
  });

  it.each([
    ['LineCommon', { title: { text: '图表标题' } }, 'actual'],
    ['LineCommon', { title: '有独立标题契约' }, 'actual'],
    ['PivotTable', { title: { text: '不是字符串别名' } }, 'actual'],
    ['PivotTable', { title: 'title 保持', heading: '明确 heading' }, 'actual'],
    ['UnknownComponent', { title: '未知类型' }, 'actual'],
    ['PivotTable', { title: '非当前实例' }, 'another'],
  ])('不替未知或明确字段猜测标题映射：%s', (type, config, id) => {
    const { service } = createService({ draftRevision: 7 });
    Object.assign(service, { toolCatalog: new AgentToolCatalogService() });
    const provider = {
      message: '修改标题',
      actions: [{ type: 'update_component', params: { id, config } }],
    };
    const plan = (service as any).normalizeDraftPlan(
      AgentRunScope.CHART,
      provider,
      [{ id: 'actual', type }],
    );
    expect(plan.steps[0].input).toEqual(provider.actions[0].params);
  });

  it('二维通用规划注入受信组件描述，三维规划不混入二维目录', () => {
    const { service } = createService({ draftRevision: 7 });
    Object.assign(service, { toolCatalog: new AgentToolCatalogService() });
    const planner = service as unknown as {
      buildPlanningInput(input: string, attachments: never[], scope: AgentRunScope): string;
    };
    const chartInput = planner.buildPlanningInput('添加日期和下拉筛选', [], AgentRunScope.CHART);
    expect(chartInput).toContain('TRUSTED_2D_COMPONENT_CATALOG_JSON');
    expect(chartInput).toContain('InputsSelect');
    expect(chartInput).toContain('不代表有完整页面编译器');
    expect(planner.buildPlanningInput('添加三维对象', [], AgentRunScope.W3D)).not.toContain('TRUSTED_2D_COMPONENT_CATALOG_JSON');
  });

  it('工作区搜索模板生成只读市场步骤，并拒绝未登记的设为模板动作', () => {
    const { service } = createService({ draftRevision: 7 });
    Object.assign(service, { toolCatalog: new AgentToolCatalogService() });
    const planner = service as unknown as {
      normalizeDraftPlan(scope: AgentRunScope, result: { message: string; actions: { type: string; params: Record<string, string> }[] }, components: [], runtime: undefined, completed: boolean, actions: string[]): AgentPlanDefinition;
    };
    const plan = (type: string, params: Record<string, string>) => planner.normalizeDraftPlan(
      AgentRunScope.PROJECT, { message: '搜索电解铝模板', actions: [{ type, params }] }, [], undefined, false, ['project.template_market'],
    );
    expect(plan('template_market', { keyword: '电解铝' }).steps).toEqual([
      expect.objectContaining({ title: '搜索模板市场', toolName: 'project.template_market', riskLevel: 'READ', executionTarget: 'client', input: { keyword: '电解铝' } }),
    ]);
    expect(() => plan('template', { target: '电解铝' })).toThrow('当前工作区不支持设为模板');
  });

  it('版本过期时在规划前失败，并回传服务端当前版本', async () => {
    const { service } = createService({ draftRevision: 7 });

    await expect(
      service.createDraft(USER_ID, buildDto({ baseRevision: 6 })),
    ).rejects.toMatchObject({
      response: {
        code: 'PROJECT_REVISION_CONFLICT',
        expectedRevision: 6,
        currentRevision: 7,
      },
    });
  });

  it('版本一致时放行到规划', async () => {
    const { service, runService } = createService({ draftRevision: 7 });

    await expect(
      service.createDraft(USER_ID, buildDto({ baseRevision: 7 })),
    ).resolves.toMatchObject({ replayed: true });
    expect(runService.startPlanning).toHaveBeenCalled();
  });

  it('客户端未提供版本时不做校验（保持兼容）', async () => {
    const { service, runService } = createService({ draftRevision: 7 });

    await expect(
      service.createDraft(USER_ID, buildDto()),
    ).resolves.toMatchObject({ replayed: true });
    expect(runService.startPlanning).toHaveBeenCalled();
  });

  it('非页面绑定范围（如 PROJECT）不受该校验影响', async () => {
    const { service, runService } = createService({ draftRevision: 7 });

    await expect(
      service.createDraft(
        USER_ID,
        buildDto({ scope: AgentRunScope.PROJECT, baseRevision: 3 }),
      ),
    ).resolves.toMatchObject({ replayed: true });
    expect(runService.startPlanning).toHaveBeenCalled();
  });

  it('页面不存在仍然先报 404，而不是版本冲突', async () => {
    const { service } = createService({ draftRevision: 7 });

    await expect(
      service.createDraft(
        USER_ID,
        buildDto({ pageUid: 'missing', baseRevision: 1 }),
      ),
    ).rejects.toThrow('页面不存在');
  });

  it('已存在 Run 的重放不受版本校验影响（幂等哈希含版本，拦下会让恢复路径无谓失败）', async () => {
    const { service, runService } = createService({
      draftRevision: 9,
      replay: true,
      created: false,
      runStatus: AgentRunStatus.READY,
    });

    await expect(
      service.createDraft(USER_ID, buildDto({ baseRevision: 3 })),
    ).resolves.toMatchObject({ replayed: true });
    expect(runService.startPlanning).not.toHaveBeenCalled();
  });

  it('冲突异常携带 409 状态码，前端可按 409 分支处理', async () => {
    const { service } = createService({ draftRevision: 2 });

    const error = await service
      .createDraft(USER_ID, buildDto({ baseRevision: 1 }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getStatus()).toBe(409);
  });
});

describe('普通问答与会话上下文', () => {
  it('短确认携带历史，学习请求交给模型且完整答复不被零步摘要覆盖', async () => {
    const run = { id: 'run', conversationId: 'conversation', status: AgentRunStatus.CREATED };
    const history = [
      { role: 'user', content: '需要生成高铁站数字孪生项目' },
      { role: 'assistant', content: '请确认需求' },
    ];
    const fullReply = '当前没有高铁站模型。可参考本地工业数字孪生布局，先规划站房、站台、客流和设备监控，再导入真实站房模型。';
    const gateway = { plan: jest.fn().mockResolvedValue({ message: fullReply, actions: [], actionSummary: '无操作', requireConfirmation: false }) };
    const runs = {
      createOrGet: jest.fn().mockResolvedValue({ run, created: true }),
      startPlanning: jest.fn().mockResolvedValue({ run, started: true }),
      bindPlanningCancellation: jest.fn().mockImplementation(async () => ({ signal: new AbortController().signal, abort: jest.fn(), release: jest.fn() })),
      completePlanning: jest.fn().mockResolvedValue(run),
      failPlanning: jest.fn(),
    };
    const log = {
      append: jest.fn().mockResolvedValue({ seq: '3' }),
      recentBefore: jest.fn().mockResolvedValue(history),
    };
    const access = { assertOwned: jest.fn() };
    const skip = { matches: () => false };
    const service = new AgentDraftPlannerService(
      runs as never, gateway as never, {} as never,
      { getReadyForRun: async () => [], bindToRun: jest.fn(), readVisionDataUrls: async () => [] } as never,
      access as never, new AgentToolCatalogService(), skip as never, skip as never,
      skip as never, skip as never, skip as never, log as never,
      { fillTitleFromFirstUserMessage: jest.fn() } as never,
    );
    for (const input of ['确认', '寻找高铁站数字孪生项目进行学习']) {
      await service.createDraft('owner', {
        input, conversationId: 'conversation', clientRequestId: input,
        scope: AgentRunScope.PROJECT, modelId: 'chosen-model',
      });
    }
    expect(access.assertOwned).toHaveBeenCalledWith('owner', 'conversation');
    expect(log.recentBefore).toHaveBeenCalledWith('conversation', '3');
    expect(gateway.plan).toHaveBeenCalledWith(expect.stringContaining('确认'), expect.any(Object), [], 'chosen-model', history);
    expect(gateway.plan.mock.calls[1][0]).toContain('受信布局样例');
    expect(gateway.plan.mock.calls[1][0]).toContain('杭州西站');
    expect(gateway.plan.mock.calls[1][0]).toContain('https://www.supconit.com/');
    expect(gateway.plan.mock.calls[1][0]).toContain('未导入任何案例的三维模型');
    expect(runs.completePlanning).toHaveBeenCalledWith('owner', 'run', { version: 1, summary: fullReply, steps: [] });
    expect(runs.failPlanning).not.toHaveBeenCalled();
  });

  it('从最近历史的完整轮次开始，保持工具参数和思考原文', async () => {
    const rows = [
      { role: 'tool', content: '窗口外工具的回执', toolCallId: 'old' },
      { role: 'user', content: '找三维资源' },
      { role: 'assistant', content: null, reasoningContent: '原始思考', toolCalls: [
        { id: 'call', type: 'function', function: { name: 'lookup', arguments: '{ "ref": "车站" }' } },
      ] },
      { role: 'tool', content: '无匹配', toolCallId: 'call' },
    ];
    const query = {
      where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(), take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([...rows].reverse()),
    };
    const log = new MessageLogService({ createQueryBuilder: () => query } as never, {} as never);
    const messages = await log.recentBefore('conversation', '105');
    expect(query.andWhere).toHaveBeenCalledWith('message.seq < :beforeSeq', { beforeSeq: '105' });
    expect(query.orderBy).toHaveBeenCalledWith('message.seq', 'DESC');
    expect(messages).toHaveLength(3);
    expect(messages[1].tool_calls).toBe(rows[2].toolCalls);
    expect(messages[1].reasoning_content).toBe('原始思考');
    expect(messages[2].tool_call_id).toBe('call');
  });
});

describe('页面设计续问的路由与归属', () => {
  const createDesignService = (parent: Record<string, unknown>) => {
    const run = {
      id: 'new-run',
      conversationId: null,
      status: AgentRunStatus.CREATED,
    };
    const plan = { version: 1, steps: [], summary: '设计方案' };
    const runService = {
      existsByClientRequest: jest.fn().mockResolvedValue(false),
      createOrGet: jest.fn().mockResolvedValue({ run, created: true }),
      startPlanning: jest.fn().mockResolvedValue({ run, started: true }),
      bindPlanningCancellation: jest.fn().mockImplementation(async () => ({ signal: new AbortController().signal, abort: jest.fn(), release: jest.fn() })),
      getOwnedRun: jest.fn().mockResolvedValue(parent),
      completePlanning: jest
        .fn()
        .mockResolvedValue({ ...run, status: AgentRunStatus.READY }),
      failPlanning: jest
        .fn()
        .mockResolvedValue({ ...run, status: AgentRunStatus.FAILED }),
    };
    const otherPlanner = {
      matches: jest.fn().mockReturnValue(true),
      createPlan: jest.fn(),
    };
    const dashboardPlanner = {
      matches: jest.fn().mockReturnValue(false),
      createDesignPlan: jest.fn().mockResolvedValue(plan),
    };
    const provider = { plan: jest.fn() };
    const service = new AgentDraftPlannerService(
      runService as never,
      provider as never,
      {
        findOneAccessibleByUser: jest
          .fn()
          .mockResolvedValue({
            id: 'project',
            draftRevision: 9,
            config: { pages: [{ pageUid: 'page' }] },
          }),
        canEditProject: () => true,
      } as never,
      {
        getReadyForRun: jest.fn().mockResolvedValue([]),
        bindToRun: jest.fn(),
        readVisionDataUrls: jest.fn().mockResolvedValue([]),
      } as never,
      {} as never,
      new AgentToolCatalogService(),
      otherPlanner as never,
      otherPlanner as never,
      otherPlanner as never,
      otherPlanner as never,
      dashboardPlanner as never,
      {} as never,
      {} as never,
    );
    const dto = {
      clientRequestId: 'request',
      input: '重新生成方案并增加数据绑定说明',
      scope: AgentRunScope.CHART,
      projectId: 'project',
      pageUid: 'page',
      baseRevision: 9,
      context: {
        source: 'CHART_EDITOR',
        dashboardDesign: { runId: 'parent-run', answers: {} },
      },
    } as unknown as CreateAgentRunDto;
    return { service, dto, runService, otherPlanner, dashboardPlanner, provider };
  };
  const parent = {
    scope: AgentRunScope.CHART,
    projectId: 'project',
    pageUid: 'page',
    planJson: {
      steps: [
        {
          toolName: 'chart.design_dashboard',
          input: {
            schemaVersion: 'glrich.dashboard-design/v1',
            design: { phase: 'questions', brief: {} },
          },
        },
      ],
    },
  };

  it('结构化续问优先进入设计通路，并读取所属用户的服务器产物', async () => {
    const { service, dto, runService, otherPlanner, dashboardPlanner } =
      createDesignService(parent);
    await service.createDraft('owner', dto);
    expect(runService.getOwnedRun).toHaveBeenCalledWith('owner', 'parent-run');
    expect(otherPlanner.matches).not.toHaveBeenCalled();
    expect(dashboardPlanner.createDesignPlan).toHaveBeenCalledWith(
      expect.objectContaining({ userInput: dto.input }),
      dto.context!.dashboardDesign,
      { phase: 'questions', brief: {} },
    );
    expect(runService.completePlanning).toHaveBeenCalled();
  });
  it('跨页面的父方案拒绝生成', async () => {
    const { service, dto, runService, dashboardPlanner } = createDesignService({
      ...parent,
      pageUid: 'another-page',
    });
    await service.createDraft('owner', dto);
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
    expect(runService.failPlanning).toHaveBeenCalledWith(
      'owner',
      'new-run',
      expect.any(String),
      expect.stringContaining('不属于当前项目与页面'),
    );
  });
  it('旧的单草稿不能伪装成多方案续问产物', async () => {
    const { service, dto, runService, dashboardPlanner } = createDesignService({
      ...parent,
      planJson: {
        steps: [{ toolName: 'chart.fill_dashboard_draft', input: {} }],
      },
    });
    await service.createDraft('owner', dto);
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
    expect(runService.failPlanning).toHaveBeenCalledWith(
      'owner',
      'new-run',
      expect.any(String),
      expect.stringContaining('已失效'),
    );
  });

  it.each([
    ['新建一个页面，页面名称：驾驶舱', 'chart.create_blank_page', { name: '驾驶舱', open: false }],
    ['帮我在当前工程里创建一个新的页面，名为「设备巡检」并打开', 'chart.create_blank_page', { name: '设备巡检', open: true }],
    ['创建一个名为「日报」的新页面', 'chart.create_blank_page', { name: '日报', open: false }],
    ['新建页面   街道态势', 'chart.create_blank_page', { name: '街道态势', open: false }],
    ['新建页面 供热 A 区，先不创建内容', 'chart.create_blank_page', { name: '供热 A 区', open: false }],
    ['先不生成内容，只需要新建页面 街道态势', 'chart.create_blank_page', { name: '街道态势', open: false }],
    ['我只需要新建页面 街道态势。先部创建内容', 'chart.create_blank_page', { name: '街道态势', open: false }],
    ['列出整个工程的所有页面', 'chart.list_pages', {}],
    ['打开页面「日报」', 'chart.switch_page', { name: '日报' }],
    ['打开首页', 'chart.switch_page', { name: '首页' }],
    ['把页面「日报」重命名为「设备日报」', 'chart.rename_page', { from: '日报', to: '设备日报' }],
    ['新建空白页面：驾驶舱', 'chart.create_blank_page', { name: '驾驶舱', open: false }],
    ['新建一页，叫「三维场景」，然后打开新页面', 'chart.create_blank_page', { name: '三维场景', open: true }],
    ['不需要任何操作，就让我选择数据', 'chart.open_data_picker', { source: 'all' }],
    ['让我选择数据模型，先不要绑定', 'chart.open_data_picker', { source: 'model' }],
  ])('直接分流：%s', async (input, toolName, params) => {
    const { service, dto, runService, provider, dashboardPlanner } = createDesignService(parent);
    dashboardPlanner.matches.mockReturnValue(true);
    await service.createDraft('owner', { ...dto, input, context: { source: dto.context!.source, availableActions: [toolName] } });
    expect(provider.plan).not.toHaveBeenCalled();
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ toolName, input: params })],
    }));
  });

  it.each(['新建页面 街道态势，并添加地图和趋势图', '新建页面 生成一套三维监控驾驶舱'])('含明确内容要求仍可进入设计：%s', async input => {
    const { service, dto, dashboardPlanner, otherPlanner } = createDesignService(parent);
    otherPlanner.matches.mockReturnValue(false);
    dashboardPlanner.matches.mockReturnValue(true);
    await service.createDraft('owner', { ...dto, input, context: { source: dto.context!.source, availableActions: ['chart.create_blank_page'] } });
    expect(dashboardPlanner.createDesignPlan).toHaveBeenCalled();
  });

  it.each(['创建新的页面', '现在我只需要新建页面。先部创建内容'])('%s 先问页名，再按答复建页', async input => {
    const { service, dto, runService, provider, dashboardPlanner } = createDesignService(parent);
    const conversationId = 'blank-page-conversation';
    const context = { source: dto.context!.source, availableActions: ['chart.create_blank_page'] };
    await service.createDraft('owner', { ...dto, input, context });
    const plan = runService.completePlanning.mock.calls[0][2] as AgentPlanDefinition;
    expect(plan.steps).toEqual([]);
    expect(plan.clarification).toBeDefined();
    Object.assign(service, { conversationAccess: { assertOwned: jest.fn() } });
    runService.getOwnedRun.mockResolvedValue({ ...parent, inputText: input, conversationId, status: AgentRunStatus.SUCCEEDED, contextJson: context, planJson: plan });
    await service.createDraft('owner', { ...dto, conversationId, input: '设备日报', context: { ...context, clarification: { runId: 'parent-run', detail: '设备日报' } } });
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ toolName: 'chart.create_blank_page', requiresConfirmation: true, input: { name: '设备日报', open: false } })],
    }));
    expect(provider.plan).not.toHaveBeenCalled();
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
  });

  it.each(['驾驶舱应该怎么设计？', '先不要生成驾驶舱'])('只回复文字：%s', async (input) => {
    const { service, dto, runService, provider, dashboardPlanner } = createDesignService(parent);
    provider.plan.mockResolvedValue({ message: '讨论布局即可。', actions: [{ type: 'add_component', params: { type: 'BarCommon' } }] });
    await service.createDraft('owner', { ...dto, input, context: { source: dto.context!.source } });
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', { version: 1, summary: '讨论布局即可。', steps: [] });
  });

  it('新增点名的类型不受八种已选实例影响，也不提前询问数据源', async () => {
    const { service, dto, runService, provider } = createDesignService(parent);
    const components = publicComponentEntries.filter(entry => entry.metadata.key !== 'Sankey').slice(0, 8)
      .map(({ metadata }) => ({ id: metadata.key, type: metadata.key, name: metadata.title }));
    const context = { source: dto.context!.source, availableActions: ['chart.add_component'],
      components, selectedComponentIds: components.map(component => component.id) };
    const input = '添加一个桑基图';
    expect(lookupComponentKnowledge(input, context).entries[0].metadata.key).toBe('Sankey');
    await service.createDraft('owner', { ...dto, input, context });
    expect(provider.plan).not.toHaveBeenCalled();
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ toolName: 'chart.add_component', input: { componentType: 'Sankey' } })],
    }));
    expect(lookupComponentKnowledge('每个车间的耗电都流去了哪里').entries[0].metadata.key).toBe('Sankey');
  });

  it('按流向图的具体用途提供选项及补充输入，提交选项后使用当前目录', async () => {
    const { service, dto, runService, provider } = createDesignService(parent);
    const context = { source: dto.context!.source, availableActions: ['chart.add_component'] };
    const input = '做一个流向图';
    await service.createDraft('owner', { ...dto, input, context });
    const { clarification } = runService.completePlanning.mock.calls[0][2] as AgentPlanDefinition;
    expect(clarification?.options).toHaveLength(3);
    expect(clarification?.inputLabel).toBeTruthy();
    const option = clarification!.options.find(label => label.includes('水平流动'))!;
    const conversationId = 'test-conversation';
    Object.assign(service, { conversationAccess: { assertOwned: jest.fn() } });
    runService.getOwnedRun.mockResolvedValue({ ...parent, inputText: input, conversationId, status: AgentRunStatus.SUCCEEDED,
      contextJson: context, planJson: { clarification } });
    await service.createDraft('owner', { ...dto, conversationId, input: option,
      context: { ...context, clarification: { runId: 'parent-run', option } } });
    expect(provider.plan).not.toHaveBeenCalled();
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ input: { componentType: 'PipelineH' } })],
    }));

    provider.plan.mockResolvedValue({ message: '按补充要求生成草案', actions: [{ type: 'add_component', params: { componentType: 'Sankey' } }] });
    await service.createDraft('owner', { ...dto, conversationId, input: '要按数量展示分配',
      context: { ...context, clarification: { runId: 'parent-run', detail: '要按数量展示分配' } } });
    expect(provider.plan.mock.calls[0][0]).toContain('要按数量展示分配');
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ input: { componentType: 'Sankey' } })],
    }));
  });

  it.each([
    ['桑基/流向图在你们组件库中的实际名称是什么，或先采用哪种替代方案？', true, '展示车间的耗电去向'],
    ['请选择要绑定的数据源？', true, '展示车间的耗电去向'],
    ['希望按部门还是按车间分组？', false, '展示车间的耗电去向'],
    ['需要绑定的电量字段在源表中的实际名称是什么？', false, '绑定实时耗电数据'],
  ] as const)('区分组件知识与业务澄清：%s', async (question, shouldRetry, goal) => {
    const { service, dto, runService, provider, otherPlanner } = createDesignService(parent);
    otherPlanner.matches.mockReturnValue(false);
    const clarification = { question, options: [], inputLabel: '请补充' };
    provider.plan.mockResolvedValueOnce({ message: question, actions: [], clarification })
      .mockResolvedValueOnce({ message: '添加草案', actions: [{ type: 'add_component', params: { componentType: 'Sankey' } }] });
    await service.createDraft('owner', { ...dto, input: '添加一个桑基图，' + goal,
      context: { source: dto.context!.source, availableActions: ['chart.add_component'] } });
    expect(provider.plan).toHaveBeenCalledTimes(shouldRetry ? 2 : 1);
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', expect.objectContaining(shouldRetry
      ? { steps: [expect.objectContaining({ input: { componentType: 'Sankey' } })] }
      : { clarification, steps: [] }));
  });

  it('重复索取组件名称或重试给出虚构类型时，保留目录事实并终止写入', async () => {
    const { service, dto, runService, provider, otherPlanner } = createDesignService(parent);
    otherPlanner.matches.mockReturnValue(false);
    provider.plan.mockResolvedValueOnce({ message: '请提供组件库中的实际名称？', actions: [] })
      .mockResolvedValueOnce({ message: '已添加', actions: [{ type: 'chart.add_component', params: { componentType: 'FakeSankey' } }] });
    await service.createDraft('owner', { ...dto, input: '添加桑基图，展示耗电去向',
      context: { source: dto.context!.source, availableActions: ['chart.add_component'] } });
    expect(provider.plan).toHaveBeenCalledTimes(2);
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', {
      version: 1, steps: [], summary: expect.stringContaining('「桑基图」'),
    });
  });

  it('用当前地球的能力说明回答飞线改红，缺少宿主添加能力时返回限制', async () => {
    const { service, dto, runService, provider } = createDesignService(parent);
    const context = { source: dto.context!.source, availableActions: [], selectedComponentIds: ['earth'],
      components: [{ id: 'earth', name: '世界航线', type: 'ThreeEarth01' }] };
    await service.createDraft('owner', { ...dto, input: '把选中组件的飞线改红', context });
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', {
      version: 1, steps: [], summary: expect.stringContaining('飞线颜色由渲染器固定'),
    });
    await service.createDraft('owner', { ...dto, input: '添加一个桑基图', context });
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', {
      version: 1, steps: [], summary: expect.stringContaining('未提供添加组件操作'),
    });
    expect(provider.plan).not.toHaveBeenCalled();
  });

  it('指定不存在的类型时说明检索结果并接受用途描述', async () => {
    const { service, dto, runService, provider, otherPlanner } = createDesignService(parent);
    otherPlanner.matches.mockReturnValue(false);
    await service.createDraft('owner', { ...dto, input: '添加一个ZZUnknownShape',
      context: { source: dto.context!.source, availableActions: ['chart.add_component'] } });
    expect(runService.completePlanning).toHaveBeenLastCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [], clarification: { question: expect.stringContaining('未找到「ZZUnknownShape」'), options: [], inputLabel: expect.any(String) },
    }));
    expect(provider.plan).not.toHaveBeenCalled();
  });

  it.each([
    ['点击「刷新」时刷新「告警明细」', ['refresh']],
    ['给「告警明细」绑定已选数据，把当前组件移到「告警明细」的右上方，点击当前组件时刷新该表', ['bind', 'place', 'refresh']],
    ['向右移动 20 像素', ['move']],
    ['@「刷新」 向右移动 20 像素', ['move']],
    ['把 @「刷新」 移到画布左侧', ['align']],
  ] as const)('按本轮原话生成单次写入计划：%s', async (input, kinds) => {
    const { service, dto, runService, provider } = createDesignService(parent);
    await service.createDraft('owner', { ...dto, input, context: {
      source: dto.context!.source, referencedComponentId: 'button', components: [
        { id: 'button', name: '刷新', type: 'InputsButton' }, { id: 'table', name: '告警明细', type: 'TablesBasic' },
      ], availableActions: ['chart.edit_page_components'], selectedData: { kind: 'model', name: '告警', key: 'model' },
    } });
    expect(provider.plan).not.toHaveBeenCalled();
    expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', expect.objectContaining({
      steps: [expect.objectContaining({ toolName: 'chart.edit_page_components', requiresConfirmation: true,
        input: { edits: kinds.map(kind => expect.objectContaining({ kind, target: expect.objectContaining({ id: kind === 'bind' ? 'table' : 'button' }),
          ...(kind === 'refresh' ? { receiver: expect.objectContaining({ id: 'table' }) } : {}) })) },
      })],
    }));
  });

  it.each([
    ['选中组件水平等距分布', undefined, 1],
    ['选中组件水平等距分布', 'a', 0],
    ['点击「重名」时刷新「第三项」', undefined, 0],
    ['把第三项向右移动10像素，然后做其他事情', undefined, 0],
  ] as const)('核对多选布局、同名引用和未识别的组合操作：%s', async (input, referencedComponentId, count) => {
    const { service, dto, runService, provider } = createDesignService(parent);
    await service.createDraft('owner', { ...dto, input, context: {
      source: dto.context!.source, referencedComponentId, selectedComponentIds: ['a', 'b', 'c'],
      components: ['a', 'b', 'c'].map(id => ({ id, type: 'TextCommon', name: id === 'c' ? '第三项' : '重名' })),
      availableActions: ['chart.edit_page_components'],
    } });
    expect(provider.plan).not.toHaveBeenCalled();
    const plan = runService.completePlanning.mock.calls.at(-1)?.[2] as AgentPlanDefinition;
    expect(plan.steps).toHaveLength(count);
    if (count) expect(plan.steps[0].input.edits).toEqual([expect.objectContaining({
      kind: 'selection-layout', target: expect.objectContaining({ id: 'a' }), others: [
        expect.objectContaining({ id: 'b' }), expect.objectContaining({ id: 'c' }),
      ],
    })]);
  });

  it.each([undefined, 'other'])('组件引用冻结写入目标：%s', async (id) => {
    const { service, dto, runService, provider, dashboardPlanner } = createDesignService(parent);
    provider.plan.mockResolvedValue({ message: '修改引用图表', actions: [{ type: 'update_component', params: { ...(id ? { id } : {}), name: '风险分布' } }] });
    await service.createDraft('owner', {
      ...dto, input: '把驾驶舱里的 @「饼图」 改名为风险分布',
      context: {
        source: dto.context!.source, referencedComponentId: 'fixed',
        selectedComponentIds: ['other'], components: [{ id: 'fixed', name: '饼图', type: 'PieCommon' }, { id: 'other', name: '饼图', type: 'PieCommon' }],
      },
    });
    expect(dashboardPlanner.createDesignPlan).not.toHaveBeenCalled();
    expect(provider.plan.mock.calls[0].slice(0, 2)).toEqual([
      expect.stringContaining('@「饼图」'),
      expect.objectContaining({ selectedComponentId: 'fixed', components: [{ id: 'fixed', name: '饼图', type: 'PieCommon', config: {} }] }),
    ]);
    if (id) {
      expect(runService.completePlanning).not.toHaveBeenCalled();
      expect(runService.failPlanning).toHaveBeenCalledWith('owner', 'new-run', expect.any(String), expect.stringContaining('与引用组件不一致'));
    } else {
      expect(runService.completePlanning).toHaveBeenCalledWith('owner', 'new-run', expect.objectContaining({
        steps: [expect.objectContaining({ toolName: 'chart.update_component', input: { id: 'fixed', name: '风险分布' } })],
      }));
    }
  });
});
