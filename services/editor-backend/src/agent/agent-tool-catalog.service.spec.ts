import { BadRequestException } from '@nestjs/common';
import { AgentToolCatalogService } from './agent-tool-catalog.service';
import { AgentRiskLevel, AgentRunScope } from './agent.types';
import { buildFallbackSemanticPlan } from './dashboard/dashboard-semantic-plan';
import { compileDashboardDraft } from './dashboard/dashboard-layout-compiler';

describe('模板市场与设为模板', () => {
  const catalog = new AgentToolCatalogService();

  it('根据当前工作区公布工具，模板市场仅接收只读导航参数', () => {
    const scope = AgentRunScope.PROJECT;
    const tools = catalog.promptCatalog(scope, ['project.template_market']);
    expect(tools.find(tool => tool.type === 'template_market')).toMatchObject({
      risk: AgentRiskLevel.READ,
      executionTarget: 'client',
      allowedInput: { keyword: 'string' },
    });
    expect(tools.some(tool => tool.type === 'template')).toBe(false);
    expect(catalog.promptCatalog(scope, ['project.template']).some(tool => tool.type === 'template')).toBe(true);
    expect(catalog.promptCatalog(scope).some(tool => tool.type === 'template_market')).toBe(false);
    const market = catalog.resolve(scope, 'project.template_market');
    expect(() => catalog.validateInput(market, {})).not.toThrow();
    expect(() => catalog.validateInput(market, { keyword: '电解铝' })).not.toThrow();
    expect(() => catalog.validateInput(market, { keyword: ' ' })).toThrow('关键词不能为空');
    expect(() => catalog.validateInput(market, { keyword: 'a'.repeat(129) })).toThrow();
    expect(() => catalog.validateInput(market, { templateId: 'unknown' })).toThrow('不允许参数');
  });
});

/**
 * CHART 域的页面级 READ 工具。
 *
 * 模型上下文里带项目页面清单（左侧页面树），因此它能回答「有哪些页面」；
 * 切换页面必须走客户端确定性解析（模型只给名称/uid 语义引用），所以这两个
 * 工具都必须是 client 执行的 READ，且暴露给模型（非 serverGeneratedOnly）。
 */
describe('AgentToolCatalogService：CHART 页面工具', () => {
  const catalog = new AgentToolCatalogService();
  it.each([AgentRunScope.CHART, AgentRunScope.PAGE])('二维 %s 明确配置与布局的协议边界', (scope) => {
    const tool = catalog.resolve(scope, 'update_component');
    expect(catalog.promptCatalog(scope).find(item => item.type === 'update_component')?.parameterNotes).toContain('params.config');
    expect(() => catalog.validateInput(tool, { id: 'nested-chart', config: { heading: '新标题' }, attr: { x: 0, h: 400 } })).not.toThrow();
    expect(() => catalog.validateInput(tool, { id: 'nested-chart', attr: { option: { heading: '新标题' } } })).toThrow('组件配置必须写入 config');
    expect(() => catalog.validateInput(tool, { id: 'nested-chart', attr: { x: '20' } })).toThrow('不是布局数值');
  });

  it('多方案工具只供领域规划器使用，独立放宽包体积而不改变其他工具的限额', () => {
    const tool = catalog.resolve(AgentRunScope.CHART, 'design_dashboard');
    expect(tool).toMatchObject({ serverGeneratedOnly: true, riskLevel: 'DRAFT', executionTarget: 'client', maxInputBytes: 8 * 1024 * 1024 });
    expect(catalog.promptCatalog(AgentRunScope.CHART).some(item => item.type === 'design_dashboard')).toBe(false);
    const design = { schemaVersion: 'glrich.dashboard-design/v1', applyMode: 'review_only', design: { strings: Array.from({ length: 10 }, () => 'x'.repeat(5000)) } };
    expect(() => catalog.validateInput(tool, design)).not.toThrow();
    expect(() => catalog.validateInput(catalog.resolve(AgentRunScope.CHART, 'fill_data_binding_draft'), { schemaVersion: 'v', applyMode: 'review_only', target: {}, draft: { strings: Array.from({ length: 10 }, () => 'x'.repeat(4000)) } })).toThrow('过大');
  });

  it('整月驾驶舱数据有独立数组与字节额度，普通模型动作限额不变', () => {
    const tool = catalog.resolve(AgentRunScope.CHART, 'fill_dashboard_draft');
    expect(tool).toMatchObject({ serverGeneratedOnly: true, maxInputArrayLength: 4096, maxInputBytes: 2 * 1024 * 1024 });
    const envelope = (source: unknown[]) => ({ schemaVersion: 'v', applyMode: 'review_only', target: {}, draft: { dataset: { source } } });
    expect(() => catalog.validateInput(tool, envelope(Array.from({ length: 1116 }, () => ({ value: 0 }))))).not.toThrow();
    expect(() => catalog.validateInput(tool, envelope(Array.from({ length: 4097 }, () => 0)))).toThrow('数组过长');
    expect(() => catalog.validateInput(tool, envelope(Array.from({ length: 513 }, () => 'x'.repeat(4096))))).toThrow('过大');
    expect(() => catalog.validateInput(catalog.resolve(AgentRunScope.CHART, 'update_component'), { values: Array.from({ length: 101 }, () => 0) })).toThrow('数组过长');
  });

  it.each([1280, 1920, 2560])(
    '%s像素应急地图／图例的完整三候选可通过受控协议',
    (width) => {
      const input = '生成事件处置进度指挥页面',
        canvas = { width, height: 1080 };
      const candidates = (['overview', 'analysis', 'operations'] as const).map(
        (designVariant) => ({
          envelope: compileDashboardDraft({
            semantic: buildFallbackSemanticPlan(input, canvas),
            target: {
              projectId: 'p1',
              pageUid: 'page',
              baseProjectRevision: 1,
              pageEmpty: true,
              baseContentHash: '',
              canvas,
            },
            userInput: input,
            source: 'fallback',
            designVariant,
          }),
        }),
      );
      for (const { envelope } of candidates)
        expect(() =>
          catalog.validateInput(
            catalog.resolve(AgentRunScope.CHART, 'fill_dashboard_draft'),
            envelope as any,
          ),
        ).not.toThrow();
      expect(() =>
        catalog.validateInput(
          catalog.resolve(AgentRunScope.CHART, 'design_dashboard'),
          {
            schemaVersion: 'v',
            applyMode: 'review_only',
            design: { candidates },
          },
        ),
      ).not.toThrow();
    },
  );

  it('受控草稿和方案仍拒绝超深结构，普通动作保持原深度限制', () => {
    const draft = Array.from({ length: 22 }).reduce<Record<string, unknown>>(
      (value) => ({ nested: value }),
      {},
    );
    const design = Array.from({ length: 26 }).reduce<Record<string, unknown>>(
      (value) => ({ nested: value }),
      {},
    );
    expect(() =>
      catalog.validateInput(
        catalog.resolve(AgentRunScope.CHART, 'fill_dashboard_draft'),
        draft,
      ),
    ).toThrow('层级过深');
    expect(() =>
      catalog.validateInput(
        catalog.resolve(AgentRunScope.CHART, 'design_dashboard'),
        design,
      ),
    ).toThrow('层级过深');
    const nested = Array.from({ length: 10 }).reduce<Record<string, unknown>>(
      (value) => ({ nested: value }),
      {},
    );
    expect(() =>
      catalog.validateInput(
        catalog.resolve(AgentRunScope.CHART, 'update_component'),
        nested,
      ),
    ).toThrow('层级过深');
  });

  it('chart.list_pages / chart.switch_page 已注册且为 client READ', () => {
    const tools = catalog.list(AgentRunScope.CHART);
    const listPages = catalog.resolve(AgentRunScope.CHART, 'chart.list_pages');
    const switchPage = catalog.resolve(AgentRunScope.CHART, 'chart.switch_page');

    expect(tools).toContain(listPages);
    expect(tools).toContain(switchPage);
    expect(listPages.riskLevel).toBe(AgentRiskLevel.READ);
    expect(switchPage.riskLevel).toBe(AgentRiskLevel.READ);
    expect(listPages.executionTarget).toBe('client');
    expect(switchPage.executionTarget).toBe('client');
    expect(listPages.requiresConfirmation).toBe(false);
    expect(switchPage.requiresConfirmation).toBe(false);
  });

  it('仅向已接入页面更名的宿主公开 chart.rename_page，写入需要确认', () => {
    const tool = catalog.resolve(AgentRunScope.CHART, 'chart.rename_page');
    expect(tool).toMatchObject({ riskLevel: AgentRiskLevel.WRITE, executionTarget: 'client', requiresConfirmation: true });
    expect(catalog.promptCatalog(AgentRunScope.CHART).some(item => item.type === tool.name)).toBe(false);
    expect(catalog.promptCatalog(AgentRunScope.CHART, ['chart.rename_page']).some(item => item.type === tool.name)).toBe(true);
  });

  it('别名可解析（page_list / page_switch / open_page）', () => {
    expect(catalog.resolve(AgentRunScope.CHART, 'page_list').name).toBe('list_pages');
    expect(catalog.resolve(AgentRunScope.CHART, 'page_switch').name).toBe('switch_page');
    expect(catalog.resolve(AgentRunScope.CHART, 'open_page').name).toBe('switch_page');
  });

  it('promptCatalog 暴露给模型并声明 allowedInput', () => {
    const exposed = catalog.promptCatalog(AgentRunScope.CHART);
    const listPages = exposed.find(tool => tool.type === 'list_pages');
    const switchPage = exposed.find(tool => tool.type === 'switch_page');

    expect(listPages).toBeTruthy();
    expect(switchPage).toBeTruthy();
    expect(listPages?.allowedInput).toEqual({ query: 'string' });
    // targetInput：模型可用 target/name/id 等语义引用
    expect(switchPage?.allowedInput).toMatchObject({ target: 'string', name: 'string' });
  });

  it('validateInput 接受语义引用，拒绝未知参数', () => {
    const switchPage = catalog.resolve(AgentRunScope.CHART, 'chart.switch_page');

    expect(() =>
      catalog.validateInput(switchPage, { target: '测试首页' }),
    ).not.toThrow();
    expect(() =>
      catalog.validateInput(switchPage, { pageUid: 'x' }),
    ).toThrow(BadRequestException);
  });
});
