import { insightDailyRows } from './modules/data';
import { compileAnalysisQuery, executeAnalysisQuery } from '../../data-access/analysis/query';
import type { AnalysisSource } from '../../data-access/analysis/source';
import { biQueryRequestSchema, biFilterSchema } from '@w3d/contracts/schemas';
import { analysisEmission } from './modules/analysis';
import { scrollingEmission } from './modules/scrolling';
import { spatialEmission, vehicleFrames } from './modules/spatial';
import { engineeringEmission } from './modules/engineering';
import { buildGeofenceSample, buildProcessDiagramSample } from '@w3d/contracts/schemas';

describe('第三批工程与围栏的数据口径', () => {
  it.each([
    ['生成电子围栏工作台', 'geofence-monitoring'], ['生成二维电子围栏数字孪生页面', 'geofence-monitoring'],
    ['生成园区三维电子围栏大屏', 'geofence-twin'], ['生成工艺流程监控页面', 'process-monitoring'],
    ['生成工艺设备数字孪生页面', 'process-twin'],
  ])('%s 由明确业务优先于地点词', (input, archetype) => {
    const plan = finalizeSemanticPlan(input, null, { width: 1920, height: 1080 });
    expect(plan.archetype).toBe(archetype); expect(plan.modules.some(m => ['geofence', 'processDiagram'].includes(m.kind))).toBe(true);
  });
  it.each(['geofence', 'processDiagram'] as const)('%s 待接入无事实，示例与原生组件共用确定性来源', kind => {
    const input = kind === 'geofence' ? '生成电子围栏工作台' : '生成工艺流程监控页面';
    const semantic = finalizeSemanticPlan(input, null, { width: 1920, height: 1080 }), recipe = DASHBOARD_RECIPES[semantic.archetype];
    const ctx: ModulePatchContext = { module: semantic.modules.find(m => m.kind === kind)!, data: buildDashboardDataset({ ...recipe.dataset, seed: 'engineering', entity: '', dayCount: 3, dayLabels: ['1', '2', '3'] }), period: { start: '2024-03-01T00:00:00+08:00', end: '2024-03-31T23:59:59+08:00' }, theme: DASHBOARD_THEMES['industrial-blue'], spacing: resolveSpacing('balanced'), body: { x: 0, y: 0, w: 900, h: 520 }, layout: 'standard', mode: 'pending' };
    const pending = engineeringEmission(ctx)![0].pending, sample = engineeringEmission({ ...ctx, mode: 'sample' })![0].pending;
    expect(pending.dataset).toBeNull(); expect(pending.dataMode).toBe('pending');
    if (kind === 'geofence') { expect(sample.dataset).toEqual(buildGeofenceSample(Date.parse(ctx.period.start))); expect(pending.currentFence).toBeNull(); }
    else { expect(sample.graph).toEqual(buildProcessDiagramSample().graph); expect(sample.dataset).toEqual(buildProcessDiagramSample().dataset); expect(pending.graph).toMatchObject({ nodes: [], edges: [] }); }
    expect(sample.sceneRef).toBe('');
  });
});

describe('统一历史复盘工作区', () => {
  const context = (): ModulePatchContext => {
    const recipe = DASHBOARD_RECIPES['spatiotemporal-review'];
    const data = buildDashboardDataset({ ...recipe.dataset, seed: 'history-review', entity: '', dayCount: 3, dayLabels: ['1', '2', '3'] });
    return { module: { id: 'review', role: 'review', kind: 'eventFeed', title: '历史事件、状态与趋势', variant: 'historyReview', metrics: [] }, data, period: { start: '2024-03-01T00:00:00+08:00', end: '2024-03-31T23:59:59+08:00' }, theme: DASHBOARD_THEMES['industrial-blue'], spacing: resolveSpacing('dense'), body: { x: 0, y: 0, w: 450, h: 700 }, layout: 'digital-twin', mode: 'sample' };
  };
  it('原目标的事件、状态、趋势和明细共用时间及实体作用域，待接入没有事实', () => {
    const ctx = context(), pending = spatialEmission({ ...ctx, mode: 'pending' })!, sample = spatialEmission(ctx)!;
    expect(sample[0].componentType).toBe('TabsContainer');
    expect(sample[0].children!.map(node => node.componentType)).toEqual(['EventFeed', 'StateTimeline', 'LineCommon']);
    expect(new Set(sample[0].children!.map(node => node.pending.timeScope))).toEqual(new Set(['dashboard-vehicles-time']));
    expect(sample[0].children!.every(node => node.pending.timeFilter === 'cursor' && node.pending.interactionScope === 'dashboard-vehicles')).toBe(true);
    expect(pending[0].children!.every(node => node.pending.dataset === null && node.pending.dataMode === 'pending')).toBe(true);
    const trend = sample[0].children![2].pending;
    expect(trend).toMatchObject({ comparisonMode: 'period', aggregate: 'average', unit: 'km/h', showTarget: false, showYear: false, showPrevious: false });
  });
  it('示例观测来自同一快照，状态只覆盖相邻帧而不外推到月底', () => {
    const ctx = context(), frames = vehicleFrames(ctx), nodes = spatialEmission(ctx)![0].children!;
    const rows = (index: number) => (nodes[index].pending.dataset as { source: Record<string, unknown>[] }).source;
    const records = spatialEmission({ ...ctx, module: { ...ctx.module, kind: 'records', variant: 'historyRecords' } })!;
    expect(rows(2)).toEqual((records[0].pending.dataset as { source: Record<string, unknown>[] }).source);
    expect(rows(2)).toHaveLength(frames.length * frames[0].entities.length);
    expect(rows(0).map(row => row.time)).toEqual(rows(2).map(row => row.time));
    for (const [index, frame] of frames.slice(0, -1).entries()) {
      const states = rows(1).filter(row => row.start === frame.at);
      expect(states).toHaveLength(frame.entities.length);
      expect(states.every(row => row.end === frames[index + 1].at)).toBe(true);
    }
    expect(rows(1).some(row => row.end === ctx.period.end)).toBe(false);
    expect(rows(2).filter(row => row.entity === frames[0].entities[0].id).every(row => row.speed === 0)).toBe(true);
  });
});

describe('滚动告警监控的受控接入',()=>{
  it.each(['生成二维告警滚动列表看板','生成事件中心，支持轮播和暂停阅读','生成报警清单和逐行阅读页面'])('明确滚动语义选择同一告警业务变体：%s',input=>{
    expect(resolveDashboardRecipe(input).archetype).toBe('alarm-scroll');
    const old=normalizeSemanticPlan({archetype:'alarm-center',modules:[{kind:'eventFeed',title:'旧事件流'}]})!;
    const plan=finalizeSemanticPlan(input,old,{width:1920,height:1080});expect(plan.archetype).toBe('alarm-scroll');expect(plan.modules.some(module=>module.kind==='scrollRecords')).toBe(true);
  });
  it.each(['生成告警事件中心，不要滚动','生成告警清单，不需要自动轮播'])('否定滚动时保持原事件流：%s',input=>expect(resolveDashboardRecipe(input).archetype).toBe('alarm-center'));
  it('显式三维意图保持空间优先，不为二维滚动表改变布局',()=>expect(resolveDashboardRecipe('生成三维设备孪生，告警列表自动滚动').layout).toBe('digital-twin'));
  it('待接入无事实，示例列表和事件详情使用同一批来源记录',()=>{
    const recipe=DASHBOARD_RECIPES['alarm-scroll'],plan=finalizeSemanticPlan('生成告警滚动监控页面',null,{width:1920,height:1080});
    const data=buildDashboardDataset({...recipe.dataset,seed:'scroll-alarm',entity:'',dayCount:3,dayLabels:['1','2','3']});
    const ctx={module:plan.modules.find(module=>module.kind==='scrollRecords')!,data,period:{start:'2026-10-01T00:00:00+08:00',end:'2026-10-03T23:59:59+08:00'},theme:DASHBOARD_THEMES['command-teal'],spacing:resolveSpacing('dense'),body:{x:0,y:0,w:1500,h:700},layout:'standard'} as Omit<ModulePatchContext,'mode'>;
    const flat=(items:ReturnType<typeof scrollingEmission>):any[]=>items?.flatMap(item=>[item,...flat(item.children||[])])||[];
    const pending=flat(scrollingEmission({...ctx,mode:'pending'})),sample=flat(scrollingEmission({...ctx,mode:'sample'}));
    expect(pending.find(item=>item.componentType==='TableScrollBoardPro').pending.dataset).toEqual([]);expect(pending.find(item=>item.componentType==='TablesBasic').pending.dataset).toBeNull();
    const list=sample.find(item=>item.componentType==='TableScrollBoardPro').pending,detail=sample.find(item=>item.componentType==='TablesBasic').pending;
    expect(list.dataset).toEqual(detail.dataset.source.map((row:Record<string,unknown>)=>list.columns.map((column:{key:string})=>row[column.key])));
    expect(detail.detailIdentity).toBe('record');expect(new Set(detail.dataset.source.map((row:{record:string})=>row.record)).size).toBe(detail.dataset.source.length);expect(sample.some(item=>item.componentType==='EventFeed')).toBe(false);
  });
});
import { specialistEmission, specialistRows, specialistTypes } from './modules/specialist';
import { buildAnalysisBlockNodes, buildMonitoringBlockNodes, buildOperationsBlockNodes, buildBusinessBlockNodes, buildFilterBarNodes, type AnalysisBusinessBlockKey, type ComponentBlockNode, type OperationsBusinessBlockKey, type BusinessBlockKey } from '@w3d/contracts/schemas';
import { energyRows, resourceRows, commandEventRows } from './modules/business';
import { buildSpatialBlockNodes,type SpatialBlockKey } from '@w3d/contracts/schemas';
import type { ModulePatchContext } from './dashboard-patches';
import {
  DASHBOARD_RECIPES,
  buildRecipeCatalogPrompt,
  resolveDashboardRecipe,
} from './dashboard-recipes';
import {
  checkDatasetConsistency,
  buildDashboardDataset,
  resolveMetricValue,
  channelSeries,
  type DashboardDataset,
  type DashboardUnits,
} from './dashboard-data';
import {
  resolveSpacing,
  minPanelHeight,
  panelBodyRect,
  DASHBOARD_THEMES,
} from './dashboard-theme';
import {
  DASHBOARD_CAPABILITIES,
  detectDashboardLayout,
  digitalTwinRegions,
  findCapability,
  isExplicitThreeDimensionalIntent,
} from './dashboard-capabilities';
import {
  finalizeSemanticPlan,
  normalizeSemanticPlan,
} from './dashboard-semantic-plan';
import { __internals } from './dashboard-layout-compiler';
import {
  builtinComponentConfig,
  componentCatalog,
  componentCatalogPrompt,
  componentSummary,
  publicComponentEntries,
  searchComponents,
} from '../../component-catalog/catalog';
import { componentCapabilitySchema } from '@w3d/contracts/schemas';
import { ApiCompatComponentController } from '../../api-compat/controllers/api-compat-component.controller';

describe('日历完整来源查询', () => {
  function source(type: AnalysisSource['adapter']['type'] = 'mysql', rows: Record<string, unknown>[] = []): AnalysisSource {
    return {
      sql: 'SELECT observed, instant, measure FROM facts WHERE tenant = ?', params: [0], dateZone: 'UTC',
      adapter: { type, createPlaceholder: () => '?' } as AnalysisSource['adapter'],
      columns: [
        { name: 'observed', type: 'datetime', nullable: true, key: '', defaultValue: null, comment: '' },
        { name: 'instant', type: type === 'mysql' || type === 'gbase' ? 'timestamp' : type === 'mssql' ? 'datetimeoffset' : 'timestamp with time zone', nullable: true, key: '', defaultValue: null, comment: '' },
        { name: 'measure', type: 'decimal', nullable: true, key: '', defaultValue: null, comment: '' },
      ],
      query: jest.fn().mockImplementation((sql: string) => Promise.resolve(sql.startsWith('SELECT CONVERT_TZ(') ? [{ __bi_zone: '2000-01-01 12:00:00' }] : rows)),
    };
  }
  const request = (patch = {}) => biQueryRequestSchema.parse({ kind: 'calendar', accessCode: 'owned', timeField: 'instant', metric: 'measure', aggregate: 'average', timeZone: 'America/New_York', ...patch });
  it.each(['mysql', 'gbase', 'postgresql', 'kingbase', 'oscar', 'xugu', 'mssql', 'dm'] as const)('编译 %s 的原生日期、年份与统计，来源参数仍在原位', type => {
    const compiled = compileAnalysisQuery(source(type), request({ year: 2026, filters: [{ field: 'instant', operator: 'day', date: '2026-11-01' }] }));
    expect(compiled.params).toEqual([0, '2026-11-01']);
    expect(compiled.sql).toContain('COUNT('); expect(compiled.sql).toContain('MIN('); expect(compiled.sql).toContain('OVER ()');
    expect(compiled.sql).toContain('2026'); expect(compiled.sql).not.toMatch(/LIMIT|OFFSET/);
    expect(compiled.sql).toContain(type === 'mysql' || type === 'gbase' ? 'CONVERT_TZ' : 'AT TIME ZONE');
    expect(compiled.sql).toContain(type === 'mssql' ? 'Eastern Standard Time' : 'America/New_York');
  });
  it('墙上时间不重新偏移；纯日期也不依赖数据库时区表', () => {
    const src = source();
    const sql = compileAnalysisQuery(src, request({ timeField: 'observed' })).sql;
    expect(sql).toContain('CAST(`observed` AS DATE)'); expect(sql).not.toContain('CONVERT_TZ');
    src.columns[0].type = 'date';
    expect(compileAnalysisQuery(src, request({ timeField: 'observed' })).sql).not.toContain('CONVERT_TZ');
    expect(compileAnalysisQuery(src, request({ timeZone: 'UTC' })).sql).not.toContain('CONVERT_TZ');
  });
  it('自动年份由完整来源最早日期决定，不读取某一页的记录', () => {
    const compiled = compileAnalysisQuery(source(), request());
    expect(compiled.sql).toContain('YEAR(`__bi_first_day`)');
    expect(compiled.sql).toContain('MIN(`__bi_day`) OVER ()');
    expect(compiled.params).toEqual([0]);
  });
  it('达梦 DATE 含时分秒，墙上时间按日截断而非再转为 DATE', () => {
    const src = source('dm');
    src.columns[0].type = 'date';
    const sql = compileAnalysisQuery(src, request({ timeField: 'observed' })).sql;
    expect(sql).toContain('TRUNC("observed")');
    expect(sql).not.toContain('CAST("observed" AS DATE)');
  });
  it.each([{ year: 0 }, { year: 10000 }, { year: 2026.5 }, { timeField: '' }])('拒绝无效日历输入 %j', patch => {
    expect(() => request(patch)).toThrow();
  });
  it.each(['0000-01-01', '2025-02-29', '2026-13-01', "2026-01-01' OR 1=1--"])('日期谓词拒绝无效日期 %s', date => {
    expect(biFilterSchema.safeParse({ field: 'instant', operator: 'day', date }).success).toBe(false);
  });
  it('拒绝未授权、非时间字段、非数值度量和无效时区', () => {
    expect(() => compileAnalysisQuery(source(), request({ timeField: 'foreign' }))).toThrow('不在接入输出');
    expect(() => compileAnalysisQuery(source(), request({ timeField: 'measure' }))).toThrow('时间字段');
    expect(() => compileAnalysisQuery(source(), request({ metric: 'observed' }))).toThrow('数值字段');
    expect(() => compileAnalysisQuery(source(), request({ timeZone: 'invalid/zone' }))).toThrow('时区无效');
    expect(() => compileAnalysisQuery(source('mssql'), request({ timeZone: 'Pacific/Honolulu' }))).toThrow('映射');
  });
  it('按原统计因子返回零、缺测和无日期计数，未下载来源记录', async () => {
    const src = source('mysql', [
      { __bi_day: '2026-11-01', __bi_rows: '10004', __bi_valid: '10003', __bi_sum: '0', __bi_min: '0', __bi_max: '0', __bi_invalid_time: '0' },
      { __bi_day: '2026-11-02', __bi_rows: '2', __bi_valid: '2', __bi_sum: '12', __bi_min: '4', __bi_max: '8', __bi_invalid_time: '0' },
      { __bi_day: null, __bi_rows: '3', __bi_valid: '0', __bi_sum: null, __bi_min: null, __bi_max: null, __bi_invalid_time: '0' },
    ]);
    const result = await executeAnalysisQuery(src, request());
    expect(result.kind).toBe('calendar');
    if (result.kind !== 'calendar') throw Error('Wrong result kind');
    expect(result.year).toBe(2026); expect(result.total).toMatchObject({ rows: 10006, valid: 10005, sum: 12 });
    expect(result.undated).toBe(3); expect(result.days).toHaveLength(2);
    expect(result.days[0].filter).toEqual({ field: 'instant', operator: 'day', date: '2026-11-01' });
    expect(src.query).toHaveBeenCalledTimes(2);
  });
  it('时区转换失败时拒绝整个结果，不将转换失败的记录当成缺日期', async () => {
    const src = source('mysql', [{ __bi_day: null, __bi_rows: 4, __bi_invalid_time: 2 }]);
    await expect(executeAnalysisQuery(src, request())).rejects.toThrow('未返回部分统计');
  });
  it('来源零日期返回明确错误，而非无效年份或部分日历', async () => {
    const src = source('mysql', [{ __bi_day: '0000-00-00', __bi_rows: 1, __bi_invalid_time: 0 }]);
    await expect(executeAnalysisQuery(src, request())).rejects.toThrow('无效日历日期');
  });
  it.each(['calendar', 'records'] as const)('MySQL 时区表缺失时，%s 不返回误导性的空统计或明细', async kind => {
    const src = source();
    src.query = jest.fn().mockResolvedValue([{ __bi_zone: null }]);
    const input = kind === 'calendar' ? request() : biQueryRequestSchema.parse({ kind, accessCode: 'owned', fields: ['instant'], rowKey: 'instant', timeZone: 'America/New_York', filters: [{ field: 'instant', operator: 'day', date: '2026-11-01' }] });
    await expect(executeAnalysisQuery(src, input)).rejects.toThrow('缺少所选时区数据');
    expect(src.query).toHaveBeenCalledTimes(1);
  });
  it('空来源仍保留明确年份、零条数与空日期集合', async () => {
    const result = await executeAnalysisQuery(source(), request({ year: 2024, aggregate: 'count', metric: undefined }));
    expect(result).toMatchObject({ kind: 'calendar', year: 2024, days: [], undated: 0, total: { rows: 0, valid: 0 } });
  });
});

describe('二维统一组件目录', () => {
  it('公开目录无重复，内部和历史组件仍保留加载路径', () => {
    expect(new Set(publicComponentEntries.map(entry => entry.metadata.key)).size).toBe(publicComponentEntries.length);
    for (const key of ['CustomComponentRenderer']) {
      expect(publicComponentEntries.some(entry => entry.metadata.key === key)).toBe(false);
      expect(componentCatalog.entries.find(entry => entry.metadata.key === key)?.implementation).toBeTruthy();
    }
    expect(publicComponentEntries.filter(entry => entry.metadata.key === 'TextCommon')).toHaveLength(1);
    expect(publicComponentEntries.find(entry => entry.metadata.key === 'InputsSelect')?.metadata.package).toBe('WebInteraction');
  });

  it('驾驶舱能力使用同一份组件描述和正文尺寸', () => {
    for (const capability of DASHBOARD_CAPABILITIES) {
      const entry = publicComponentEntries.find(item => item.metadata.key === capability.componentType)!;
      expect(entry.capability?.dashboard).toEqual({
        kind: capability.kind, title: capability.title, description: capability.description,
        minBody: capability.minBody, recommendedBody: capability.recommendedBody,
      });
    }
    expect(DASHBOARD_CAPABILITIES).toHaveLength(43);
    expect(componentCatalog.entries.some(entry => entry.metadata.key === 'MapGIS2D')).toBe(false);
  });

  it('有描述不等于可编译或业务已经接通', () => {
    const select = publicComponentEntries.find(entry => entry.metadata.key === 'InputsSelect')!;
    expect(componentSummary(select).support).toBe('described');
    expect(componentSummary(publicComponentEntries.find(entry => entry.metadata.key === 'LineCommon')!).support).toBe('dashboard-compiled');
    expect(componentSummary({ ...select, capability: undefined }).support).toBe('catalog-only');
    expect(componentCapabilitySchema.safeParse({ ...select.capability, configuration: [{
      path: 'option.multiple', type: 'enum', description: '缺枚举值',
    }] }).success).toBe(false);
    expect(componentCapabilitySchema.safeParse({ ...select.capability, aiReady: true }).success).toBe(false);
    const capability={...select.capability,data:{...select.capability!.data,ownedPaths:Array.from({length:32},(_,index)=>`option.field${index}`)}};
    expect(componentCapabilitySchema.safeParse(capability).success).toBe(true);
    expect(componentCapabilitySchema.safeParse({...capability,data:{...capability.data,ownedPaths:[...capability.data.ownedPaths,'option.overflow']}}).success).toBe(false);
  });

  it('按中文语义检索，提示词最多八项且不包含内部代理', () => {
    expect(searchComponents('需要日期和下拉筛选').map(entry => entry.metadata.key)).toContain('InputsSelect');
    expect(searchComponents('CustomComponentRenderer')).toEqual([]);
    const prompt = componentCatalogPrompt('指标 趋势 对比 排名 地图 筛选 容器 视频 标题 文本');
    const payload = JSON.parse(prompt.split('\n')[1]);
    expect(payload.candidates.length).toBeLessThanOrEqual(8);
    expect(payload.revision).toBe(componentCatalog.revision);
    expect(prompt).toContain('不代表有完整页面编译器');
  });

  it('无外部配置时 API 仍返回完整目录，禁止读取内部组件', async () => {
    const controller = new ApiCompatComponentController();
    jest.spyOn(controller as unknown as { loadPresentationOverrides(): Promise<null> }, 'loadPresentationOverrides').mockResolvedValue(null);
    expect((await controller.getComponentConfig()).data).toEqual(builtinComponentConfig());
    expect(controller.getCatalog('LineCommon').data.components[0].key).toBe('LineCommon');
    expect(controller.getCapability('LineCommon').data.capability?.dashboard?.kind).toBe('trend');
    expect(() => controller.getCapability('CustomComponentRenderer')).toThrow('组件不在公开目录中');
  });

  it('旧物理分类文件不能覆盖主分类或将内部组件加入公开库', async () => {
    const controller = new ApiCompatComponentController();
    const presentation = builtinComponentConfig();
    presentation.components = [
      { keyName: 'InputsSelect', parentKey: 'Informations', displayName: '业务筛选', sortOrder: 3 },
      { keyName: 'CustomComponentRenderer', parentKey: 'Charts', displayName: '内部代理', sortOrder: 1 },
    ];
    jest.spyOn(controller as unknown as { loadPresentationOverrides(): Promise<typeof presentation> }, 'loadPresentationOverrides').mockResolvedValue(presentation);
    const result = (await controller.getComponentConfig()).data;
    expect(result.components.find(item => item.keyName === 'InputsSelect')).toMatchObject({ parentKey: 'WebInteraction', displayName: '业务筛选' });
    expect(result.components.some(item => item.keyName === 'CustomComponentRenderer')).toBe(false);
    expect(result.components).toHaveLength(publicComponentEntries.length);
  });
});

/**
 * 业务配方与示例数据口径。
 *
 * 这一组测试守的是"生成下限"：需求 -> 配方 -> 布局/主题的判定顺序，
 * 以及"一份数据驱动整页"的口径不变量。它们比 UI 测试更该常跑 ——
 * 一旦判定顺序被改乱，症状是"用户要设备监控、结果给了三维铺底"，
 * 而且不会报错。
 */
describe('审查回归：数据与设计', () => {
  it.each([0, 1, 5, 38, 68, 132])(
    '低总量 %i 在任意月末种子下精确分配且非负',
    (total) => {
      for (let seed = 0; seed < 100; seed += 1) {
        const data = buildDashboardDataset({
          ...DASHBOARD_RECIPES['energy-twin'].dataset,
          seed: String(seed),
          entity: '',
          dayCount: 31,
          dayLabels: [],
          volumeRange: { min: total, max: total },
        });
        expect(checkDatasetConsistency(data)).toEqual([]);
        expect(
          data.daily.every(
            (point) => Number.isInteger(point.volume) && point.volume >= 0,
          ),
        ).toBe(true);
        expect(
          data.regions.every(
            (point) => Number.isInteger(point.value) && point.value >= 0,
          ),
        ).toBe(true);
      }
    },
  );

  it.each([
    '厂区能耗二维大屏',
    '设备监控不要三维',
    'GIS 指挥大屏不用3D',
    '园区不要数字孪生',
  ])('显式二维优先：%s', (text) => {
    expect(resolveDashboardRecipe(text).layout).toBe('standard');
    expect(isExplicitThreeDimensionalIntent(text)).toBe(false);
  });

  it('否定二维不应屏蔽肯定三维', () => {
    expect(resolveDashboardRecipe('不要二维，要三维设备监控').layout).toBe(
      'digital-twin',
    );
  });

  it('缺省 generic 不覆盖设备配方，改名/重排指标不按下标串通道', () => {
    const raw = normalizeSemanticPlan({
      modules: [
        {
          kind: 'metricRow',
          metrics: [
            { name: '累计产量', unit: '吨', channel: 'volume' },
            { name: '在线率', unit: '%', channel: 'volume' },
          ],
        },
      ],
    })!;
    const plan = finalizeSemanticPlan('车间设备监控大屏', raw);
    expect(plan.archetype).toBe('equipment-monitoring');
    const metrics = plan.modules.find(
      (module) => module.kind === 'metricRow',
    )!.metrics;
    expect(metrics[0].channel).toBeUndefined();
    expect(metrics[1].channel).toBe('online');
    const data = buildDashboardDataset({
      ...DASHBOARD_RECIPES['regional-governance'].dataset,
      seed: 'channels',
      entity: '',
      dayCount: 31,
      dayLabels: [],
    });
    expect(resolveMetricValue('累计产量', '吨', data)).toBe(data.totals.output);
    expect(resolveMetricValue('事件数', '起', data)).toBe(data.totals.volume);
    expect(resolveMetricValue('办结事件数', '起', data)).toBe(
      data.totals.output,
    );
    expect(resolveMetricValue('能耗强度', 'kWh/t', data)).toBe(
      data.totals.intensity,
    );
    expect(resolveMetricValue('事件数', '起', data, 'volume')).toBe(
      channelSeries(data, 'volume').reduce((a, b) => a + b, 0),
    );
    expect(resolveMetricValue('在线设备', '台', data, 'online')).toBe(
      data.totals.deviceRunning,
    );
  });
});

describe('业务配方判定', () => {
  it.each([
    ['生成一个二维生产设备运行监控页面，包含状态矩阵、设备详情、外部健康评分、状态时段和趋势，保留已有数据绑定。', 'production-operations'],
    ['创建状态矩阵，设备健康评分使用外部来源', 'production-operations'],
    ['产线运行监控，同时展示设备健康评分', 'production-operations'],
    ['生成设备健康与运行页面，补充生产状态矩阵', 'device-health'],
    ['设备健康诊断看板', 'device-health'],
  ])('主业务与辅助评分分别判定：%s', (input, expected) => {
    const recipe = resolveDashboardRecipe(input);
    expect(recipe.archetype).toBe(expected);
    if (expected === 'production-operations') {
      expect(recipe.modules).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'statusMatrix', variant: 'productionStatus' }),
        ]),
      );
    }
  });

  it('二维设备监控不会被地点词误判成三维铺底', () => {
    // 曾经的根因：DIGITAL_TWIN_INTENT_PATTERN 含「车间/工厂」，
    // 「车间设备监控大屏」于是被套上三维底座，把最该看清的明细挤掉
    expect(resolveDashboardRecipe('做一个车间设备监控大屏').archetype).toBe(
      'equipment-monitoring',
    );
    expect(detectDashboardLayout('做一个车间设备监控大屏')).toBe('standard');
    expect(resolveDashboardRecipe('厂区设备台账明细看板').archetype).toBe(
      'equipment-monitoring',
    );
    expect(resolveDashboardRecipe('工厂机组状态实时监控').archetype).toBe(
      'equipment-monitoring',
    );
    expect(resolveDashboardRecipe('车间设备监控大屏').layout).toBe('standard');
  });

  it('生产 BI 中的设备在线率是辅助指标，不改成设备监控配方', () => {
    expect(
      resolveDashboardRecipe(
        '参考极简工业风创建电解铝生产BI页面，包含产量、能耗、设备在线率、趋势和明细',
      ).archetype,
    ).toBe('generic');
    expect(resolveDashboardRecipe('创建厂区三维生产BI页面').layout).toBe(
      'digital-twin',
    );
  });

  it('显式三维诉求不会被二维监控词推翻', () => {
    expect(resolveDashboardRecipe('做一个厂区数字孪生3D大屏').archetype).toBe(
      'campus-twin',
    );
    expect(resolveDashboardRecipe('三维设备监控数字孪生').layout).toBe(
      'digital-twin',
    );
    expect(resolveDashboardRecipe('车间三维可视化大屏').layout).toBe(
      'digital-twin',
    );
    expect(isExplicitThreeDimensionalIntent('车间三维可视化大屏')).toBe(true);
    expect(isExplicitThreeDimensionalIntent('车间设备监控大屏')).toBe(false);
  });

  it('按业务域选三维配方：能耗/指挥/治理各有归属', () => {
    expect(resolveDashboardRecipe('厂区能耗数字孪生大屏').archetype).toBe(
      'energy-twin',
    );
    expect(resolveDashboardRecipe('三维能源管理驾驶舱').archetype).toBe(
      'energy-twin',
    );
    expect(resolveDashboardRecipe('GIS 指挥态势大屏').archetype).toBe(
      'gis-command',
    );
    expect(resolveDashboardRecipe('园区治理三维大屏').archetype).toBe(
      'regional-governance',
    );
    // 只说地点、没有业务域线索时用区域治理兜底
    expect(resolveDashboardRecipe('工厂三维大屏').archetype).toBe(
      'regional-governance',
    );
  });

  it('没有任何线索时走通用二维骨架', () => {
    expect(resolveDashboardRecipe('做一个生产数据驾驶舱').archetype).toBe(
      'generic',
    );
    expect(detectDashboardLayout('做一个生产数据驾驶舱')).toBe('standard');
  });

  it('配方目录完整且每个配方都有页码级的模块组合', () => {
    Object.entries(DASHBOARD_RECIPES).forEach(([key, recipe]) => {
      expect(recipe.archetype).toBe(key);
      const blocks: Record<string, AnalysisBusinessBlockKey> = { dimensionDrill: 'DimensionDrillPanel', targetDetail: 'TargetAchievementPanel', distributionPanel: 'DistributionAnalysis' };
      const leaves = (nodes: ComponentBlockNode[]):number => nodes.reduce((sum,node)=>sum+(node.children?leaves(node.children):1),0);
      const operationBlocks:Record<string,OperationsBusinessBlockKey>={deviceHealth:'DeviceHealthPanel',productionStatus:'ProductionStatusPanel',kpiOverview:'KpiOverview',dataQuality:'DataQualityPanel'};
      const business: Record<string,BusinessBlockKey> = {energyFlow:'EnergyFlowPanel',eventCommand:'EventCommandPanel',resourceUtilization:'ResourceUtilizationPanel'};
      const spatial:Record<string,SpatialBlockKey>={inspectionPatrol:'InspectionPatrolPanel',vehicleTracking:'VehicleTrackingPanel',cameraMonitor:'CameraMonitorPanel'};
      const count = recipe.modules.reduce((total, module) => total + (module.variant==='biSpecialist' ? Object.keys(specialistTypes).length*(buildFilterBarNodes(960,64,'pending').length+2) : spatial[module.variant || '']?leaves(buildSpatialBlockNodes(spatial[module.variant!],1080,960,'pending')):module.variant==='vehicleNavigation'?2:business[module.variant || ''] ? leaves(buildBusinessBlockNodes(business[module.variant!],960,800,'pending')) : module.kind==='filterBar' ? buildFilterBarNodes(960,64,'pending').length : operationBlocks[module.variant || '']?leaves(buildOperationsBlockNodes(operationBlocks[module.variant!],960,720,'pending')):module.variant==='alarmLocate' ? leaves(buildMonitoringBlockNodes('AlarmLocatePanel',960,640,'pending')) : blocks[module.variant || ''] ? buildAnalysisBlockNodes(blocks[module.variant!], 960, 600, 'pending').length : 1), 0);
      expect(count).toBeGreaterThanOrEqual(6);
      expect(recipe.modules.length).toBeLessThanOrEqual(8);
      // 每个配方都要有标题，否则三维布局的顶部条会空着
      expect(recipe.modules.some((module) => module.kind === 'title')).toBe(
        true,
      );
      // 三维配方必须声明场景策略（否则无法决定底座是复用还是留空）
      if (recipe.layout === 'digital-twin') {
        expect(recipe.scenePolicy).toBe('reuse-existing');
      }
    });
  });

  it('模型可以选配方，但改变不了布局', () => {
    const plan = normalizeSemanticPlan({
      theme: '设备监控',
      archetype: 'energy-twin',
      modules: [
        {
          kind: 'trend',
          title: '在线率趋势',
          metrics: [{ name: '在线率', unit: '%' }],
        },
      ],
    })!;
    // 用户说的是设备监控（二维），模型挑三维能耗配方必须被拒绝
    const finalized = finalizeSemanticPlan('车间设备监控大屏', plan, {
      width: 1920,
      height: 1080,
    });
    expect(finalized.archetype).toBe('equipment-monitoring');
    expect(finalized.layout).toBe('standard');
    // 反过来，模型挑的配方与布局一致时被采纳
    const twin = finalizeSemanticPlan('厂区大屏', plan, {
      width: 1920,
      height: 1080,
    });
    expect(twin.archetype).toBe('energy-twin');
    expect(twin.layout).toBe('digital-twin');
  });

  it('提示词给出配方目录（模型只能在这里面选）', () => {
    const catalog = buildRecipeCatalogPrompt();
    Object.keys(DASHBOARD_RECIPES).forEach((key) => {
      expect(catalog).toContain(`archetype: ${key}`);
    });
  });
});

describe('示例数据口径', () => {
  const recipe = DASHBOARD_RECIPES['energy-twin'];
  const data = buildDashboardDataset({
    seed: 'test:seed',
    entity: '电解厂',
    regionNames: recipe.dataset.regionNames,
    devicePrefix: recipe.dataset.devicePrefix,
    deviceMix: recipe.dataset.deviceMix,
    dayCount: 15,
    dayLabels: Array.from(
      { length: 15 },
      (_, index) => `0${(index % 9) + 1}-01`,
    ),
    units: recipe.dataset.units,
    volumeRange: recipe.dataset.volumeRange,
    outputPerDay: recipe.dataset.outputPerDay,
    intensityScale: recipe.dataset.intensityScale,
    rateRange: recipe.dataset.rateRange,
  });

  it('自洽性检查全部通过（合计、状态计数、强度反算）', () => {
    expect(checkDatasetConsistency(data)).toEqual([]);
  });

  it('区域构成合计精确等于总量，趋势合计也等于总量', () => {
    const regionSum = data.regions.reduce((acc, item) => acc + item.value, 0);
    const dailySum = data.daily.reduce((acc, item) => acc + item.volume, 0);
    expect(regionSum).toBe(data.totals.volume);
    expect(dailySum).toBe(data.totals.volume);
  });

  it('明细行数等于对象总数，各状态计数与指标一致', () => {
    expect(data.devices).toHaveLength(data.totals.deviceTotal);
    const running = data.devices.filter((item) => item.state === '运行').length;
    const standby = data.devices.filter((item) => item.state === '待机').length;
    const alert = data.devices.filter((item) => item.state === '关注').length;
    expect(running).toBe(data.totals.deviceRunning);
    expect(standby).toBe(data.totals.deviceStandby);
    expect(alert).toBe(data.totals.deviceAlert);
    expect(running + standby + alert).toBe(data.totals.deviceTotal);
  });

  it('同一个名称在任何地方取到同一个值', () => {
    const fromName = resolveMetricValue('总能耗', '万kWh', data);
    const fromChannel = channelSeries(data, 'volume');
    expect(fromName).toBe(data.totals.volume);
    expect(fromChannel.reduce((acc, item) => acc + item, 0)).toBe(fromName);
  });

  it('确定性：同一 seed 与同一入参产出完全相同的数据', () => {
    const input = {
      seed: 'test:seed',
      entity: '电解厂',
      regionNames: recipe.dataset.regionNames,
      devicePrefix: recipe.dataset.devicePrefix,
      deviceMix: recipe.dataset.deviceMix,
      dayCount: 15,
      dayLabels: Array.from(
        { length: 15 },
        (_, index) => `0${(index % 9) + 1}-01`,
      ),
      units: recipe.dataset.units,
      volumeRange: recipe.dataset.volumeRange,
      outputPerDay: recipe.dataset.outputPerDay,
      intensityScale: recipe.dataset.intensityScale,
      rateRange: recipe.dataset.rateRange,
    };
    expect(buildDashboardDataset(input)).toEqual(buildDashboardDataset(input));
  });
});

describe('主题与间距', () => {
  it('密度映射到不同的间距，正文高度按密度换算', () => {
    const balanced = resolveSpacing('balanced');
    const dense = resolveSpacing('dense');
    expect(dense.gap).toBeLessThan(balanced.gap);
    expect(dense.headerH).toBeLessThan(balanced.headerH);
    // 正文最小高度必须换算成面板高度再比较：
    // 直接拿 body 的 220 去比面板高度会低估需求，图表被压扁却"通过"
    expect(minPanelHeight(220, balanced)).toBe(220 + balanced.headerH + 8);
    const panel = { x: 0, y: 0, w: 400, h: 300 };
    const body = panelBodyRect(panel, balanced);
    expect(body.h).toBe(300 - balanced.headerH - 8);
    expect(body.w).toBe(400 - balanced.inset * 2);
  });

  it('分区计算随配方的侧栏比例变化，且中央区始终为正', () => {
    const wide = digitalTwinRegions(
      { width: 1920, height: 1080 },
      { sideRatio: 0.25 },
    );
    const narrow = digitalTwinRegions(
      { width: 1920, height: 1080 },
      { sideRatio: 0.215 },
    );
    expect(wide.left.w).toBeGreaterThan(narrow.left.w);
    expect(wide.center.w).toBeLessThan(narrow.center.w);
    expect(wide.center.w).toBeGreaterThan(120);
    // 比例越界时收敛到安全区间，不会把中央区吃成负数
    const extreme = digitalTwinRegions(
      { width: 1920, height: 1080 },
      { sideRatio: 0.9 },
    );
    expect(extreme.center.w).toBeGreaterThan(0);
  });
});

describe('布局数学（水位法与行打包）', () => {
  const { planHeights, packRows, pickDroppableIndex } = __internals;

  it('水位法：被抬到最小高度的项，其超出部分从其余项按权重扣回', () => {
    const plan = planHeights(846, 8, [
      { weight: 1.2, minH: 260 },
      { weight: 1.4, minH: 260 },
      { weight: 1.1, minH: 260 },
    ]);
    expect(plan.fits).toBe(true);
    // 关键点：均值差不多都够，第三项被抬升后总和仍必须等于可用高度
    expect(plan.heights.reduce((acc, item) => acc + item, 0)).toBe(846 - 16);
    plan.heights.forEach((height) =>
      expect(height).toBeGreaterThanOrEqual(260),
    );
    // 非等分：权重大的行更高
    expect(plan.heights[1]).toBeGreaterThan(plan.heights[2]);
  });

  it('水位法：最小高度之和放不下时报告 fits=false', () => {
    const plan = planHeights(300, 12, [
      { weight: 1, minH: 200 },
      { weight: 1, minH: 200 },
    ]);
    expect(plan.fits).toBe(false);
  });

  it('行打包：跳过放不下的模块，不留整列空洞', () => {
    const modules = [
      { span: 2 },
      { span: 1 },
      { span: 2 },
      { span: 1 },
      { span: 3 },
    ] as never[];
    const rows = packRows(modules, 3);
    expect(rows.map((row) => row.length)).toEqual([2, 2, 1]);
    rows.forEach((row) => {
      const used = row.reduce(
        (acc, item) => acc + Math.min(item.span || 1, 3),
        0,
      );
      expect(used).toBeLessThanOrEqual(3);
    });
  });

  it('裁剪顺序由优先级决定，而不是"总砍最后一个"', () => {
    const modules = [
      { priority: 'primary', title: 'a' },
      { priority: 'supporting', title: 'b' },
      { priority: 'secondary', title: 'c' },
    ] as never[];
    expect(pickDroppableIndex(modules)).toBe(1);
    // 同级时取最后一个（保留靠前的信息）
    const sameLevel = [
      { priority: 'secondary', title: 'a' },
      { priority: 'secondary', title: 'b' },
    ] as never[];
    expect(pickDroppableIndex(sameLevel)).toBe(1);
  });
});

describe('组件能力目录的一致性', () => {
  it.each([
    ['生成园区数字孪生总览驾驶舱', 'campus-twin', 'regional-governance'],
    ['生成三维楼宇设备管理页面', 'building-management', 'equipment-twin'],
    ['生成二维楼宇设备管理页面', 'building-workbench', 'equipment-monitoring'],
  ])('园区楼宇固定业务模块不能被同布局旧配方或残缺模块覆盖：%s', (input, wanted, other) => {
    for (const archetype of [wanted, other]) {
      const raw = normalizeSemanticPlan({
        archetype,
        modules: [{ kind: 'trend', title: '单独趋势' }],
      })!;
      const plan = finalizeSemanticPlan(input, raw);
      expect(plan.archetype).toBe(wanted);
      const recipe = DASHBOARD_RECIPES[wanted as keyof typeof DASHBOARD_RECIPES];
      expect(plan.modules.map(module => module.role)).toEqual(
        recipe.modules.map(module => module.role),
      );
      expect(plan.modules.map(module => module.variant)).toEqual(
        recipe.modules.map(module => module.variant || 'default'),
      );
    }
  });
  it('每个模块 kind 都能在能力目录里找到正文最小尺寸', () => {
    const kinds = Object.values(DASHBOARD_RECIPES)
      .flatMap((recipe) => recipe.modules.map((module) => module.kind))
      .filter((kind) => kind !== 'title' && kind !== 'infoBar');
    kinds.forEach((kind) => {
      const capability = DASHBOARD_CAPABILITIES.find(
        (item) => item.kind === kind,
      );
      expect(capability).toBeDefined();
      expect(capability!.minBody.h).toBeGreaterThan(0);
      expect(capability!.minBody.w).toBeGreaterThan(0);
    });
  });

  it('配方引用的模块类型全部是真实存在的组件（模型不能发明组件）', () => {
    const dataset: DashboardDataset = buildDashboardDataset({
      seed: 'x',
      entity: 'e',
      regionNames: ['a'],
      devicePrefix: 'd',
      dayCount: 3,
      dayLabels: ['a', 'b', 'c'],
      units: {
        volume: 'v',
        output: 'o',
        intensity: 'i',
        rate: '%',
        device: '台',
      },
    });
    expect(dataset.totals.volume).toBeGreaterThan(0);
    // 每个 kind 都有一个非空的组件类型映射（编译期靠空值会静默变成折线图）
    Object.keys(DASHBOARD_RECIPES).forEach((key) => {
      DASHBOARD_RECIPES[key as keyof typeof DASHBOARD_RECIPES].modules.forEach(
        (module) => {
          expect(findCapability(kindToComponent(module.kind))).toBeDefined();
        },
      );
    });
  });
});

function kindToComponent(kind: string): string {
  const map: Record<string, string> = {
    geofence: 'GeofencePanel', processDiagram: 'ProcessDiagram',
      kpiCompare: 'IndicatorCard', histogram: 'Histogram', boxPlot: 'BoxPlot', records: 'TablesBasic',scrollRecords:'TableScrollBoardPro', eventFeed:'EventFeed',sceneToolbar:'SceneToolbar',statusMatrix:'StatusMatrix',energyFlow:'Sankey',entityTree:'EntityTree',gantt:'GanttChart',sceneTime:'SceneTimeController',videoWall:'VideoWall',heatmap:'Heatmap',graph:'Graph',...specialistTypes,
    trend: 'LineCommon',
    trendDual: 'BarLine',
    compare: 'BarCommon',
    ranking: 'BarCrossrange',
    share: 'PieCommon',
    gauge: 'Dial',
    table: 'ScreenDataTable',
    metricRow: 'ScreenMetricValue',
    title: 'ScreenMainTitle',
    infoBar: 'ScreenTopInfoBar',
    pivot: 'PivotTable',
    bullet: 'BulletChart',
    stateTimeline: 'StateTimeline',
    sceneLayers: 'SceneLayerControl',
    sceneViews: 'SceneViewNavigator',
    sceneFloors: 'BuildingFloorSelector',
    sceneLegend: 'SceneLegend',
    floorPlan: 'FloorPlanView',
    status: 'StatusIndicator',
    filterBar: 'Container',
  };
  return map[kind] || '';
}

describe('指标名称 -> 口径解析（顺序即口径）', () => {
  const build = (units: DashboardUnits) =>
    buildDashboardDataset({
      seed: 'metric-map',
      entity: '测试',
      regionNames: ['甲', '乙', '丙'],
      devicePrefix: '对象',
      dayCount: 10,
      dayLabels: Array.from({ length: 10 }, (_, index) => `D${index + 1}`),
      units,
    });
  const energyUnits: DashboardUnits = {
    volume: '万kWh',
    output: '吨',
    intensity: 'kWh/t',
    rate: '%',
    device: '台',
  };
  const eventUnits: DashboardUnits = {
    volume: '起',
    output: '起',
    intensity: '起/点',
    rate: '%',
    device: '个',
  };

  it('窄规则先于宽规则：「设备总数」不能取到总量', () => {
    const data = build(energyUnits);
    expect(resolveMetricValue('设备总数', '台', data)).toBe(
      data.totals.deviceTotal,
    );
    expect(resolveMetricValue('监测点位', '个', data)).toBe(
      data.totals.deviceTotal,
    );
    expect(resolveMetricValue('累计总量', '万kWh', data)).toBe(
      data.totals.volume,
    );
  });

  it('「在线设备」取数量而不是在线率', () => {
    const data = build(energyUnits);
    expect(resolveMetricValue('在线设备', '台', data)).toBe(
      data.totals.deviceRunning,
    );
    expect(resolveMetricValue('在线率', '%', data)).toBe(data.totals.online);
    expect(resolveMetricValue('设备在线率', '%', data)).toBe(data.totals.online);
    expect(resolveMetricValue('铝液综合交流电耗', '千瓦时/吨', data)).toBe(data.totals.intensity);
  });

  it('「事件总数」是总量口径，与区域构成/趋势合计一致', () => {
    const data = build(eventUnits);
    expect(resolveMetricValue('事件总数', '起', data)).toBe(data.totals.volume);
    const regionSum = data.regions.reduce((acc, item) => acc + item.value, 0);
    const trendSum = channelSeries(data, 'volume').reduce(
      (acc, item) => acc + item,
      0,
    );
    expect(regionSum).toBe(data.totals.volume);
    expect(trendSum).toBe(data.totals.volume);
  });

  it('「告警次数」取记录条数，与清单行数同源', () => {
    const data = build(energyUnits);
    expect(resolveMetricValue('告警次数', '次', data)).toBe(
      data.totals.alertCount,
    );
    expect(data.alerts).toHaveLength(data.totals.alertCount);
    // 按对象分组后的合计仍等于总条数（"按对象排名"与"清单"对得上）
    const grouped = new Map<string, number>();
    data.alerts.forEach((alert) =>
      grouped.set(alert.name, (grouped.get(alert.name) || 0) + 1),
    );
    expect(
      Array.from(grouped.values()).reduce((acc, item) => acc + item, 0),
    ).toBe(data.totals.alertCount);
  });
});


describe('A1 逐日明细守恒', () => {
  it.each([0, 1, 38, 6359])('总量 %i 在日、区域和设备之间精确分配且非负', total => {
    const data = buildDashboardDataset({ ...DASHBOARD_RECIPES['bi-analysis'].dataset, seed: 'filter-grain', entity: '', dayCount: 7, dayLabels: ['1','2','3','4','5','6','7'], volumeRange: { min: total, max: total } });
    const rows = insightDailyRows({ data, period: { start: '2026-10-01T00:00:00+08:00', end: '2026-10-07T23:59:59+08:00' } } as ModulePatchContext);
    expect(rows).toHaveLength(data.devices.length * 7);
    expect(rows.every(row => row.value >= 0 && Number.isInteger(row.value))).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.value, 0)).toBe(total);
    expect(rows.reduce((sum, row) => sum + row.previousYear, 0)).toBe(Math.round(total / 1.08));
    expect(rows.reduce((sum, row) => sum + row.previousPeriod, 0)).toBe(Math.round(total / 1.03));
    for (const region of data.regions) expect(rows.filter(row => row.category === region.name).reduce((sum, row) => sum + row.value, 0)).toBe(region.value);
    const days = [...new Set(rows.map(row => row.time))];
    days.forEach((time, index) => expect(rows.filter(row => row.time === time).reduce((sum, row) => sum + row.value, 0)).toBe(data.daily[index].volume));
  });
});


describe('热力和关系的受控模块',()=>{
  const data=buildDashboardDataset({...DASHBOARD_RECIPES['bi-analysis'].dataset,seed:'matrix-graph',entity:'',dayCount:7,dayLabels:['1','2','3','4','5','6','7']});
  const base={data,period:{start:'2026-10-01T00:00:00+08:00',end:'2026-10-07T23:59:59+08:00'},theme:DASHBOARD_THEMES['industrial-blue'],spacing:resolveSpacing('dense'),body:{x:0,y:0,w:640,h:420},layout:'standard'};
  it.each(Object.keys(specialistTypes))('%s 有独立适配，pending 不携带数据，sample 引用由代码产生',kind=>{
    const context={...base,module:{id:'m1',kind,title:'专业分析',role:'analysis',metrics:[],variant:'default'}} as ModulePatchContext;
    const pending=specialistEmission({...context,mode:'pending'})![0],sample=specialistEmission({...context,mode:'sample'})![0];
    expect(pending.componentType).toBe(specialistTypes[kind as keyof typeof specialistTypes]);expect(pending.pending.dataset).toBeNull();expect(pending.pending.dataMode).toBe('pending');
    const source=(sample.pending.dataset as any).source;expect(source.length).toBeGreaterThan(0);expect(new Set(source.map((row:any)=>row.record)).size).toBe(source.length);
    if(kind==='gantt'){
      expect(specialistEmission({...context,module:{...context.module,variant:'patrolTasks'},mode:'sample'})).toBeNull();
      expect(sample.pending).toMatchObject({ganttFields:{task:'record',progress:'progress',resources:'resources',dependencies:'dependsOn',actualStart:'actualStart',actualEnd:'actualEnd'},ganttProgressUnit:'percent'});
      expect(source.map((row:any)=>row.progress)).toEqual([0,50,100,0,50,100]);expect(source[0].actualStart).toBeNull();expect(source[0].actualEnd).toBeNull();expect(source[2].actualEnd).toBeTruthy();
      expect(source.slice(1).every((row:any,index:number)=>row.dependsOn[0].task===source[index].record)).toBe(true);
    }
  });
  it('队列分段以同批样例设备为分母，窗口成熟度明确；平行与区间总量保持来源口径',()=>{
    const context={...base,mode:'sample',module:{id:'m1',kind:'cohort',title:'队列',role:'analysis',metrics:[]}} as ModulePatchContext;
    const cohorts=specialistRows(context,'cohort') as any[];
    expect(cohorts.filter(row=>row.period===0).reduce((sum,row)=>sum+row.denominator,0)).toBe(data.devices.length);
    expect(cohorts.some(row=>row.cohort==='2026-10')).toBe(true);
    expect(cohorts.every(row=>row.windowState==='pending'?row.value===null:row.value>=0&&row.value<=row.denominator)).toBe(true);
    expect(specialistRows(context,'parallel').reduce((sum,row)=>sum+Number(row.value),0)).toBe(data.totals.volume);
    expect(specialistRows(context,'rangeBand').reduce((sum,row)=>sum+Number(row.value),0)).toBe(data.totals.volume);
  });
  it.each(['heatmap','graph'] as const)('%s 的 pending 不带事实，sample 使用代码生成的明确字段',kind=>{
    const context={...base,module:{id:'m1',kind,title:'来源分析',role:'analysis',metrics:[]}};
    const pending=analysisEmission({...context,mode:'pending'} as ModulePatchContext)![0];
    const sample=analysisEmission({...context,mode:'sample'} as ModulePatchContext)![0];
    expect(pending.pending.dataset).toBeNull();expect(pending.pending.dataMode).toBe('pending');
    expect(sample.pending.dataset).toBeDefined();
    if(kind==='heatmap')expect(sample.pending).toMatchObject({analysisMode:'matrix',fields:{entity:'entity',category:'category',column:'name',value:'value'}});
    else {
      expect(sample.pending).toMatchObject({analysisMode:'entities',selectionMode:'entities',unit:''});
      const source=(sample.pending.dataset as any).source,ids=new Set(source.map((row:any)=>row.entity));
      expect(ids.size).toBe(source.length);
      expect(source.filter((row:any)=>row.parent).every((row:any)=>ids.has(row.parent))).toBe(true);
    }
  });
});

describe('分析配方意图分层',()=>{
  it.each([['生成巡检任务工作台','inspection-workbench'],['二维车间巡检任务计划','inspection-workbench'],['生成二维巡检任务工作台，保留已有事件进度和资源绑定','inspection-workbench'],['生成应急指挥工作台，补充巡检任务排程','emergency-command'],['生成专业BI分析，补充巡检任务与事件进度','bi-specialist'],['运输巡检驾驶舱','transport-inspection'],['三维车辆轨迹跟踪','transport-inspection'],['时空复盘驾驶舱','spatiotemporal-review'],['摄像头视频监控页面','camera-monitoring']])('%s 保留对应业务页',(input,key)=>expect(resolveDashboardRecipe(input).archetype).toBe(key));
  it.each([['能源成本与单耗分析','energy-cost'],['事件处置进度指挥','emergency-command'],['应急指挥与摄像头视频监控页面','emergency-command'],['工位容量与利用率','operations-overview']])('%s 使用对应业务口径',(input,key)=>{
    expect(resolveDashboardRecipe(input).archetype).toBe(key);
    expect(resolveDashboardRecipe(`三维${input}`).layout).toBe('digital-twin');
  });
  it.each([
    ['生成多维 BI 交叉分析页面；透视交叉、目标比较和设备状态时段联动', 'bi-analysis'],
    ['生成多维商业智能分析页面，包含目标达成与质量分布', 'bi-analysis'],
    ['生成专业 BI 工作台，保留目标比较与七类分析页签', 'bi-specialist'],
    ['目标达成分析，包含透视交叉与来源记录', 'target-analysis'],
  ])('主 BI 意图与从属模块不混淆：%s', (input, archetype) => {
    expect(resolveDashboardRecipe(input).archetype).toBe(archetype);
  });
  it.each([['经营总览驾驶舱','business-overview'],['目标达成分析','target-analysis'],['质量异常分布分析','quality-analysis']])('%s 保留对应受控配方',(input,archetype)=>expect(resolveDashboardRecipe(input).archetype).toBe(archetype));
  it('明确三维优先于分析词，明确二维解除空间布局',()=>{
    expect(resolveDashboardRecipe('三维设备质量监控').layout).toBe('digital-twin');
    expect(resolveDashboardRecipe('不要三维，质量分布分析').archetype).toBe('quality-analysis');
  });
  it('告警事件中心使用实体详情定位组合，显式三维仍遵循空间优先',()=>{
    expect(resolveDashboardRecipe('告警事件中心').archetype).toBe('alarm-center');
    expect(resolveDashboardRecipe('三维告警事件中心').layout).toBe('digital-twin');
    expect(resolveDashboardRecipe('二维告警清单和定位').archetype).toBe('alarm-center');
  });
  it('运营资源与质量按语义角色保留各自标题和变体',()=>{
    const first=finalizeSemanticPlan('生成运营数据驾驶舱',null,{width:1920,height:1080});
    expect(first.theme).toBe('运营数据驾驶舱');
    const second=finalizeSemanticPlan('生成运营数据驾驶舱',{...first,modules:[...first.modules].reverse()},{width:1920,height:1080});
    expect(second.modules.find(module=>module.role==='quality')).toMatchObject({title:'运行数据质量',variant:'dataQuality'});
    expect(second.modules.find(module=>module.role==='resources')).toMatchObject({title:'资源容量与利用',variant:'resourceUtilization'});
  });
});

describe('能源、事件与资源的示例事实',()=>{
  const context = (total:number) => {
    const data=buildDashboardDataset({...DASHBOARD_RECIPES['energy-cost'].dataset,seed:'energy-facts',entity:'',dayCount:7,dayLabels:['1','2','3','4','5','6','7'],volumeRange:{min:total,max:total}});
    return {data,period:{start:'2026-10-01T00:00:00+08:00',end:'2026-10-07T23:59:59+08:00'}} as ModulePatchContext;
  };
  it.each([0,1,38,6359])('总能耗 %i 的金额分、产出和逐日合计守恒',total=>{
    const ctx=context(total),rows=energyRows(ctx);
    expect(rows.reduce((sum,row)=>sum+row.value,0)).toBe(total);
    expect(rows.reduce((sum,row)=>sum+Math.round(row.cost*100),0)).toBe(total*80);
    expect(rows.reduce((sum,row)=>sum+row.output,0)).toBe(ctx.data.totals.output);
    [...new Set(rows.map(row=>row.time))].forEach((time,index)=>expect(rows.filter(row=>row.time===time).reduce((sum,row)=>sum+row.output,0)).toBe(ctx.data.daily[index].output));
  });
  it('资源容量是显式快照，事件进度保留 0 且不伪造工单地址',()=>{
    const ctx=context(600),resources=resourceRows(ctx),events=commandEventRows(ctx);
    expect(resources.every(row=>row.available+row.used===row.capacity&&row.capacityUnit==='位')).toBe(true);
    expect(resources.some(row=>row.used===0)).toBe(true);
    expect(new Set(resources.map(row=>row.entity)).size).toBe(resources.length);
    expect(events[0].progress).toBe(0);
    expect(events.every(row=>row.ticketUrl===''&&Array.isArray(row.resources))).toBe(true);
    expect(new Set(events.map(row=>row.record)).size).toBe(events.length);
  });
});
