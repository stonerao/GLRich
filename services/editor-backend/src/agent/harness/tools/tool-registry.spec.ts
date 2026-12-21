import { z } from 'zod';
import { toWireJsonSchema } from '@w3d/contracts/schemas';
import {
  PROVIDER_TOOL_NAME_PATTERN,
  canMixDomains,
  findToolByProviderName,
  toProviderToolName,
  findTool,
  routeToolCall,
  validateRegistry,
  visibleTools,
  type AgentToolDef,
} from './registry';
import { scoreTools, searchTools, toProviderTools, toToolCatalogBlock } from './search';
import { buildProjectEntityGraph } from '../resolve/project-entity-adapter';
import { resolveReference } from '../resolve/reference-resolver';

/** 跨 2D / 3D / DATA 三个域的代表性工具集。 */
function buildTools(): AgentToolDef[] {
  const empty = z.object({});
  return [
    {
      name: 'chart.add_component',
      domain: '2d',
      risk: 'WRITE',
      target: 'client',
      summary: '在大屏页面新增组件',
      keywords: ['新增', '添加', '大屏', '组件'],
      wire: z.object({ componentKey: z.string(), x: z.number(), y: z.number() }),
      requiresConfirmation: true,
    },
    {
      name: 'chart.fill_data_binding_draft',
      domain: '2d',
      risk: 'DRAFT',
      target: 'server',
      serverGeneratedOnly: true,
      summary: '生成数据绑定草稿（仅服务端）',
      keywords: ['数据绑定', '草稿'],
      wire: z.object({ componentId: z.string() }),
      requiresConfirmation: false,
    },
    {
      name: 'w3d.add_component',
      domain: '3d',
      risk: 'WRITE',
      target: 'client',
      summary: '在三维场景新增组件',
      keywords: ['新增', '添加', '三维', '场景', '模型'],
      wire: z.object({ componentType: z.string(), name: z.string() }),
      requiresConfirmation: true,
    },
    {
      name: 'w3d.list_components',
      domain: '3d',
      risk: 'READ',
      target: 'server',
      summary: '列出场景中的组件',
      keywords: ['列出', '查询', '组件', '场景'],
      wire: z.object({ type: z.string().optional() }),
      requiresConfirmation: false,
    },
    {
      name: 'w3d.remove_component',
      domain: '3d',
      risk: 'DESTRUCTIVE',
      target: 'client',
      summary: '删除场景组件',
      keywords: ['删除', '移除', '组件'],
      wire: z.object({ componentId: z.string() }),
      requiresConfirmation: true,
    },
    {
      name: 'data.fill_http_access_draft',
      domain: 'data',
      risk: 'DRAFT',
      target: 'server',
      serverGeneratedOnly: true,
      summary: '生成 HTTP 数据接入草稿（仅服务端）',
      keywords: ['数据接入', 'http', '接口', '草稿'],
      wire: z.object({ documentText: z.string() }),
      requiresConfirmation: false,
    },
    {
      name: 'data.list',
      domain: 'data',
      risk: 'READ',
      target: 'server',
      summary: '列出可用的数据源与接入配置',
      keywords: ['列出', '数据', '数据源', '接入'],
      wire: empty,
      requiresConfirmation: false,
    },
    {
      name: 'meta.capture_viewport',
      domain: 'meta',
      risk: 'READ',
      target: 'client',
      summary: '截取二维或三维视口画面',
      keywords: ['截图', '视口', '画面', '看'],
      wire: z.object({ target: z.enum(['2d', '3d']) }),
      requiresConfirmation: false,
    },
  ];
}

describe('registry：工具表自洽性是可执行验收条件', () => {
  it('示例工具集本身合法', () => {
    expect(validateRegistry(buildTools())).toEqual([]);
  });

  it('前缀与 domain 不一致时报错', () => {
    const tools = buildTools();
    tools[0] = { ...tools[0], name: 'w3d.wrong_prefix' };
    const issues = validateRegistry(tools);
    expect(issues.some((issue) => issue.problem.includes('前缀与 domain 不一致'))).toBe(true);
  });

  it('破坏性操作漏标确认时报错（防止新增工具时遗忘）', () => {
    const tools = buildTools().map((tool) =>
      tool.name === 'w3d.remove_component' ? { ...tool, requiresConfirmation: false } : tool,
    );
    const issues = validateRegistry(tools);
    expect(issues.some((issue) => issue.problem.includes('破坏性操作必须'))).toBe(true);
  });

  it('Wire Schema 含被静默丢弃的约束时报错（M1 纪律在工具层落地）', () => {
    const tools = buildTools();
    tools.push({
      name: 'meta.bad',
      domain: 'meta',
      risk: 'READ',
      target: 'server',
      summary: '违例工具',
      keywords: ['违例'],
      // min(2) 会被 JSON Schema 静默丢弃，必须在注册时就被拦住
      wire: z.object({ name: z.string().min(2) }),
      requiresConfirmation: false,
    });

    const issues = validateRegistry(tools);
    expect(issues.some((issue) => issue.problem.includes('Wire Schema 无法下发'))).toBe(true);
  });

  it('重复名称被报出', () => {
    const tools = [...buildTools(), buildTools()[0]];
    const issues = validateRegistry(tools);
    expect(issues.some((issue) => issue.problem.includes('重复'))).toBe(true);
  });

  it('serverGeneratedOnly 的工具对模型不可见', () => {
    const visible = visibleTools(buildTools()).map((tool) => tool.name);
    expect(visible).not.toContain('data.fill_http_access_draft');
    expect(visible).not.toContain('chart.fill_data_binding_draft');
    expect(visible).toContain('w3d.add_component');
  });

  it('按名称与别名都能查到工具', () => {
    const tools = buildTools();
    expect(findTool(tools, 'w3d.add_component')?.domain).toBe('3d');
    expect(findTool(tools, '不存在')).toBeNull();
  });
});

describe('registry：路由（server 通路必须打开）', () => {
  const tools = buildTools();

  it('纯服务端读工具走 server，不再被适配器缺失拦住', () => {
    const decision = routeToolCall(findTool(tools, 'w3d.list_components')!);
    expect(decision.target).toBe('server');
    expect(decision.reason).toContain('纯服务端能力');
  });

  it('需要改编辑器状态的工具走 client 租约', () => {
    expect(routeToolCall(findTool(tools, 'w3d.add_component')!).target).toBe('client');
  });

  it('服务端生成型工具只允许服务端执行', () => {
    const decision = routeToolCall(findTool(tools, 'data.fill_http_access_draft')!);
    expect(decision.target).toBe('server');
    expect(decision.reason).toContain('不可直接调用');
  });

  it('跨域混用是允许的（数字孪生的常态）', () => {
    expect(canMixDomains(tools)).toBe(true);
  });
});

describe('search：相关度决定谁进来，名称决定顺序', () => {
  const tools = buildTools();

  it('按意图召回相关工具', () => {
    const hit = searchTools(tools, '新增三维模型').map((tool) => tool.name);
    expect(hit).toContain('w3d.add_component');
  });

  it('结果按名称字典序，而非按分数（防止顺序漂移击穿缓存）', () => {
    const hit = searchTools(tools, '组件').map((tool) => tool.name);
    const sorted = [...hit].sort((left, right) => left.localeCompare(right));
    expect(hit).toEqual(sorted);
  });

  it('同一查询重复调用结果完全一致（确定性）', () => {
    const first = JSON.stringify(searchTools(tools, '数据'));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(JSON.stringify(searchTools(tools, '数据'))).toBe(first);
    }
  });

  it('分数只用于筛选：命中项按分数取，输出顺序仍按名称', () => {
    const scored = scoreTools(tools, '新增三维');
    expect(scored.length).toBeGreaterThan(0);
    // 分数降序（用于挑选）
    for (let index = 1; index < scored.length; index += 1) {
      expect(scored[index - 1].score).toBeGreaterThanOrEqual(scored[index].score);
    }
  });

  it('检索永远不返回 serverGeneratedOnly 工具（权限提升通道必须关闭）', () => {
    for (const query of ['草稿', '数据接入', '数据绑定', 'draft']) {
      const hit = searchTools(tools, query).map((tool) => tool.name);
      expect(hit).not.toContain('data.fill_http_access_draft');
      expect(hit).not.toContain('chart.fill_data_binding_draft');
    }
  });

  it('maxRisk 能收窄到只读场景', () => {
    const hit = searchTools(tools, '', { maxRisk: 'READ' }).map((tool) => tool.risk);
    expect(hit.every((risk) => risk === 'READ')).toBe(true);
  });

  it('domains 能限定域，但默认不限（跨域混用）', () => {
    expect(searchTools(tools, '', { domains: ['3d'] }).every((tool) => tool.domain === '3d')).toBe(true);
    expect(new Set(searchTools(tools, '').map((tool) => tool.domain)).size).toBeGreaterThan(1);
  });

  it('空查询返回全部可见工具且顺序稳定', () => {
    const hit = searchTools(tools, '');
    expect(hit.length).toBe(visibleTools(tools).length);
    expect(hit.map((tool) => tool.name)).toEqual(
      [...hit.map((tool) => tool.name)].sort((left, right) => left.localeCompare(right)),
    );
  });

  it('工具目录块的顺序与输入顺序无关（缓存不被击穿）', () => {
    const forward = toToolCatalogBlock(tools).content;
    const backward = toToolCatalogBlock([...tools].reverse()).content;
    expect(backward).toBe(forward);
  });

  it('provider 工具定义可直接生成且顺序稳定（M1 的转换器在此真正用上）', () => {
    const visible = visibleTools(tools);
    const providerTools = toProviderTools(
      visible,
      (schema, options) => toWireJsonSchema(schema, { strict: options.strict }).schema,
    );

    expect(providerTools.length).toBe(visible.length);
    // 顺序稳定
    expect(providerTools.map((entry) => entry.function.name)).toEqual(
      [...providerTools.map((entry) => entry.function.name)].sort((left, right) => left.localeCompare(right)),
    );
    // 参数已是可下发的 JSON Schema（strict 清洗过）
    // provider 名是下划线形式（点号会被真实端点拒绝）
    const addComponent = providerTools.find((entry) => entry.function.name === 'w3d_add_component');
    expect(addComponent?.function.parameters).toMatchObject({ type: 'object' });
  });
});

describe('project-entity-adapter：从真实数据建图', () => {
  const source = {
    projectId: 'proj-1',
    projectName: '智慧园区',
    pages: [{ pageUid: 'home', name: '首页大屏' }],
    components: [
      { id: 'c-ac-01', name: 'A栋3层-空调-01', type: 'RealtimeEntityTracker' },
      { id: 'c-ac-02', name: 'A栋3层-空调-02', type: 'RealtimeEntityTracker' },
      { id: 'c-model', name: '园区主模型', type: 'ModelLoader' },
      { id: 'c-typed', name: '未命名设备', type: 'ModelLoader', space: { building: 'B栋', floor: '2层' } },
    ],
    variables: [{ name: 'totalPower' }],
    buildingPoints: [{ id: 'bp-1', name: 'A栋东门点位' }],
  };

  it('组件 / 变量 / 页面 / 点位都进入实体图', () => {
    const { stats } = buildProjectEntityGraph(source);
    expect(stats.components).toBe(4);
    expect(stats.variables).toBe(1);
    expect(stats.pages).toBe(1);
    expect(stats.buildingPoints).toBe(1);
  });

  it('区分权威空间与命名推断（推断结果必须可识别）', () => {
    const { stats } = buildProjectEntityGraph(source);
    expect(stats.authoritativeSpaces).toBe(1);
    expect(stats.inferredSpaces).toBe(2);
  });

  it('端到端：中文指代经真实数据适配器后能解析到 ID', () => {
    const { graph } = buildProjectEntityGraph(source);
    const outcome = resolveReference(graph, { space: { building: 'A栋', floor: '三层' }, category: '空调' });

    expect(outcome.status).toBe('resolved');
    if (outcome.status !== 'resolved') return;
    expect(outcome.entities.map((entity) => entity.id).sort()).toEqual(['c-ac-01', 'c-ac-02']);
  });

  it('权威空间信息不会被命名推断覆盖', () => {
    const { graph } = buildProjectEntityGraph(source);
    const entity = graph.byId.get('c-typed');
    expect(entity?.space).toEqual({ building: 'B栋', floor: '2层', inferred: false });
  });

  it('完全没有空间线索时给出可操作的提示，而不是留下无解的空结果', () => {
    const { warnings } = buildProjectEntityGraph({
      components: [{ id: 'c-1', name: '设备一' }],
    });
    expect(warnings.join(' ')).toContain('建议在组件命名中包含楼栋与楼层');
  });

  it('只有推断空间时提示"改名会导致指代结果变化"', () => {
    const { warnings } = buildProjectEntityGraph({
      components: [{ id: 'c-1', name: 'A栋3层-设备' }],
    });
    expect(warnings.join(' ')).toContain('改名会导致指代结果变化');
  });

  it('空项目不抛错', () => {
    const { graph, stats } = buildProjectEntityGraph({});
    expect(graph.entities).toHaveLength(0);
    expect(stats.components).toBe(0);
  });
});

describe('provider 工具名：点号会被端点拒绝（实测踩过的坑）', () => {
  it('内部名转 provider 名：点号变下划线', () => {
    expect(toProviderToolName('w3d.add_component')).toBe('w3d_add_component');
    expect(toProviderToolName('chart.fill_data_binding_draft')).toBe(
      'chart_fill_data_binding_draft',
    );
  });

  it('转换结果必须匹配 provider 的字符集约束', () => {
    for (const tool of buildTools()) {
      expect(PROVIDER_TOOL_NAME_PATTERN.test(toProviderToolName(tool.name))).toBe(true);
    }
  });

  it('**下发的工具名绝不能带点号**（带点号会被真实端点拒绝）', () => {
    const visible = visibleTools(buildTools());
    const providerTools = toProviderTools(
      visible,
      (schema, options) => toWireJsonSchema(schema, { strict: options.strict }).schema,
    );

    for (const entry of providerTools) {
      expect(entry.function.name).not.toContain('.');
      expect(PROVIDER_TOOL_NAME_PATTERN.test(entry.function.name)).toBe(true);
    }
  });

  it('模型回传的 provider 名能映射回内部工具（否则会表现为"调了不存在的工具"）', () => {
    const tools = buildTools();
    expect(findToolByProviderName(tools, 'w3d_add_component')?.name).toBe('w3d.add_component');
    expect(findToolByProviderName(tools, 'data_list')?.name).toBe('data.list');
    expect(findToolByProviderName(tools, '不存在_工具')).toBeNull();
  });

  it('往返一致：内部名 → provider 名 → 内部名', () => {
    for (const tool of buildTools()) {
      const providerName = toProviderToolName(tool.name);
      expect(findToolByProviderName(buildTools(), providerName)?.name).toBe(tool.name);
    }
  });

  it('注册校验会拦住无法转换出合法 provider 名的工具', () => {
    const tools = buildTools();
    tools.push({
      name: 'meta.带中文的工具',
      domain: 'meta',
      risk: 'READ',
      target: 'server',
      summary: '非法名',
      keywords: ['非法'],
      wire: z.object({}),
      requiresConfirmation: false,
    });

    const issues = validateRegistry(tools);
    expect(issues.some((issue) => issue.problem.includes('下发给 provider 的工具名非法'))).toBe(
      true,
    );
  });
});
