import { normalizeChineseNumber } from '../harness/resolve/units';
import { industrialReadRequestText, pureObjectReadRequest, requestsAllObjectPages } from './query-summary';

type Row = Record<string, unknown>;
type Topic = 'summary' | 'actions' | 'objects' | 'production' | 'state';
type Receipt = { name: string; input: Row; data: unknown };

const record = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const string = (value: unknown): value is string => typeof value === 'string';
const names = new Set(['get_scene_summary', 'list_actions', 'list_objects', 'get_view_objects', 'get_object', 'read_details', 'get_page_state']);
const objectDetailFields = ['ref', 'name', 'kind', 'source', 'position', 'size', 'visible', 'distance',
  'screen', 'anchorPosition', 'boundsCenter', 'boundsSource'] as const;
const headPattern = /(?:前|首)\s*(\d+|[零〇一二两三四五六七八九十百千万]+)(?=\s*(?:个|项|条|名|位|章|种|[、，,。；;：:\s]|$))|\bfirst\s+(\d+)/gi;
const nameOf = (value: string) => value.replace(/^(?:(?:chart|w3d)\.)?industrial_/, '');
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
  record(item) ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const cell = (value: unknown) => (value === undefined ? '未提供' : JSON.stringify(value) ?? '未提供').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
const table = (columns: string[], rows: unknown[][]) => [
  `| ${columns.join(' | ')} |`, `| ${columns.map(() => '---').join(' | ')} |`,
  ...rows.map(row => `| ${row.map(cell).join(' | ')} |`),
];

function requestedTopics(input: string): Set<Topic> {
  const text = industrialReadRequestText(input);
  const topics = new Set<Topic>();
  if (/get_scene_summary|modelMeshes|模型网格|(?:场景|物体|对象).{0,30}(?:分类|构成|汇总)|按\s*kind|scene\s+(?:summary|counts)|object\s+(?:summary|categories)/i.test(text)) topics.add('summary');
  if (/list_actions|(?:动作|操作|功能).{0,30}(?:目录|清单|有哪些|条件)|action\s+(?:list|catalog|directory)|available\s+(?:actions|operations)/i.test(text)) topics.add('actions');
  if (/(?:生产流程|生产讲解|production).{0,30}(?:详情|状态|章节|支路|state|stage|branch)|(?:全部|所有)章节/i.test(text)) topics.add('production');
  if (/get_page_state|页面状态|活动工作台|会话模式|(?:渲染|业务).{0,8}(?:是否|就绪)|page\s+state|session\s+mode/i.test(text)) topics.add('state');
  if (/list_objects|get_view_objects|下(?:一)?(?:批|页)|next\s+(?:page|batch)/i.test(text) ||
      (!topics.has('summary') && /(?:列出|查询|读取|获取|返回|list|query|read).{0,60}(?:对象|物体|车辆|人员|vehicle|person|objects)/i.test(text)) ||
      (topics.has('summary') && (/\bref\b|对象名称|物体名称/i.test(text) || [...text.matchAll(headPattern)].length > 0))) topics.add('objects');
  return topics;
}

export function isIndustrialFactReadRequest(input: string): boolean {
  return pureObjectReadRequest(input) && !/截图|图像|图片|附件|\b(?:image|screenshot|attachment)\b/i.test(industrialReadRequestText(input)) && requestedTopics(input).size > 0;
}

function requestedHead(input: string): number | null | undefined {
  const matches = [...input.matchAll(headPattern)];
  if (!matches.length) return undefined;
  const values = matches.map(match => Number(normalizeChineseNumber(match[1] || match[2])));
  return values.every(integer) && values.every(value => value === values[0]) ? values[0] : null;
}

function fieldsCovered(input: string, topics: Set<Topic>, objectDetail = false): boolean {
  const request = industrialReadRequestText(input);
  const allowed: Record<Topic, string[]> = {
    summary: ['场景', '物体', '对象', '分类', '构成', '总数', '数量', '模型网格数', '模型网格', 'modelMeshes', 'kind', 'counts', 'total', '口径说明', '统计口径', '口径', '说明', '统计'],
    actions: ['动作', '操作条件', '目录', '清单', '总数', '数量', '名称', '名字', '所属域', '域', 'name', 'domain', 'enabled', 'condition'],
    objects: ['匹配总数', '总数', '数量', '当前分页状态', '分页状态', '分页', '对象', '物体', '车辆', '人员', '列表', '名称', '名字', 'ref', 'name', 'kind', 'source', 'area', 'offset', 'limit', 'returned', 'hasMore', 'nextOffset', 'next'],
    production: ['当前流程状态', '流程状态', '生产流程', '状态', '章节', '支路', '名称', '名字', '播放状态', '播放时间', '时间', 'mode', 'phase', 'index', 'time', 'local', 'duration', 'playing', 'active', 'ready', 'branch', 'selection', 'following', 'detailsExpanded', 'flags'],
    state: ['页面状态', '状态', '活动工作台', '选中对象', '渲染', '业务', '是否', '就绪', '会话模式', '模式', '会话', 'selected', 'session', 'readiness'],
  };
  // 未实现的字段不能被一张基础事实表冒充；复杂详情继续原规划链。
  const unsupported = objectDetail ? request.replace(/\b(?:position|size|screen|distance|anchorPosition|boundsCenter|boundsSource)\b/g, '') : request;
  if (/日期|\bdate\b|任务|记录|异常|指标|趋势|位置|尺寸|坐标|屏幕|距离|速度|颜色|负责人|\b(?:tasks?|records?|alarms?|metrics?|trend|position|size|bounds|screen|distance|speed|color|owner)\b/i.test(unsupported)) return false;
  const words = [...topics].flatMap(key => allowed[key]).concat(['返回', '告诉我', '告知', '输出', '提供', '以及', '这份', '本次', '当前', '全部', '所有', '实际', '真实', '原始', '完整', '对应', '字段', '如下', '前', '首', '名称', '数量', '项', '个', '条', '章', '的', '按', '及', '和', '与', '其']);
  if (objectDetail) words.push(...objectDetailFields, '每页', '取', '先', '再', '这次', '唯一', '对象详情', '详情', 'get_object', '回执', '缺失', '或', 'null', '如实', '说明');
  const demands = request.split('，').flatMap(clause => {
    const value = clause.trim();
    if (/^(?:(?:请|实际|只读|只|仅)\s*)*(?:返回|告诉我|告知|输出|提供)|^(?:以及|和|与|及)/.test(value)) return [value];
    if (topics.has('objects')) {
      const tail = /(?:对象|物体|车辆|人员)(?:的)?([^，]*)$/.exec(value)?.[1];
      if (tail) return [tail];
    }
    const suffixes: Array<[Topic, RegExp]> = [['actions', /(?:目录|清单)(?:的|中)?(.+)$/],
      ['summary', /(?:分类|构成|汇总|概览)(?:的)?(.+)$/], ['production', /(?:详情|章节|支路)(?:的)?(.+)$/], ['state', /页面状态(?:的)?(.+)$/]];
    for (const [key, pattern] of suffixes) {
      const tail = topics.has(key) ? pattern.exec(value)?.[1] : undefined;
      if (tail) return [tail];
    }
    return [];
  });
  if (!demands.every(demand => {
    let rest = demand;
    for (const word of [...words].sort((a, b) => b.length - a.length)) rest = rest.split(word).join('');
    return !/[\p{L}\p{N}]/u.test(rest.replace(/[\d零〇一二两三四五六七八九十百千万]+/g, ''));
  })) return false;
  // 整个请求也必须可覆盖，不能只检查“返回”后的字段而漏掉前面的筛选、排序或多页要求。
  let rest = request.replace(/__read_only_constraint__/g, '').replace(headPattern, '');
  if (topics.has('objects')) {
    rest = rest.replace(/\bkind\s*(?:为|是|=|:|：)\s*[a-z_]+/gi, '')
      .replace(/\barea\s*(?:为|是|=|:|：)\s*[^，,。；;\s]+/gi, '')
      .replace(/(?:查询|列出|读取)(?:当前|三维场景中|场景中|位于|在)*([^，,。；;\s]+?(?:区域|转运线|供料线|保障线|工序|区|线))(?:的|中|内)/g, '查询')
      .replace(/当前视野|镜头内|in\s+(?:the\s+)?(?:current\s+)?view/gi, '');
  }
  const vocabulary = [...words, ...[...topics].map(key => ({ summary: 'get_scene_summary', actions: 'list_actions', objects: 'list_objects', production: 'read_details', state: 'get_page_state' })[key]),
    'get_view_objects', '工作台', '详情', '页面', '运行', '场景中', '场景', '三维', '当前', '这里只', '这里', '实际', '只读取', '只读', '只需', '仅需', '只', '仅', '请', '帮我',
    '查询', '读取', '查看', '列出', '获取', '统计', '汇总', '概览', '摘要', '原样', '报告', '调用', '操作条件', '没有', '明确说明', '的', '中', '全部', '所有',
    ...(topics.has('objects') ? ['车辆', '人员', '无人机', '机器人', 'vehicle', 'vehicles', 'person', 'persons', 'drone', 'drones', 'robot', 'robots'] : []),
    'please', 'only', 'read', 'query', 'list', 'get', 'current', 'scene', 'objects', 'object', 'summary', 'counts', 'total', 'all', 'the', 'and', 'of', 'in', '3d'];
  for (const word of vocabulary.sort((a, b) => b.length - a.length)) rest = rest.split(word).join('');
  return !/[\p{L}\p{N}]/u.test(rest);
}

function args(input: Row): Row | null {
  if (input.args !== undefined) return record(input.args) ? input.args : null;
  return Object.fromEntries(Object.entries(input).filter(([key]) => !['workspace', 'process', 'sceneRef', 'pageUid'].includes(key)));
}

function topic(row: Receipt): Topic | null {
  if (row.name === 'get_scene_summary') return 'summary';
  if (row.name === 'list_actions') return 'actions';
  if (row.name === 'list_objects' || row.name === 'get_view_objects') return 'objects';
  if (row.name === 'read_details' && row.input.workspace === 'production') return 'production';
  return row.name === 'get_page_state' ? 'state' : null;
}

function validPage(data: Row): boolean {
  if (!integer(data.total) || !integer(data.offset) || !integer(data.limit) || data.limit === 0 || !integer(data.returned) ||
      !Array.isArray(data.objects) || data.returned !== data.objects.length || data.returned > data.limit ||
      data.returned > Math.max(0, data.total - data.offset) || typeof data.hasMore !== 'boolean') return false;
  if (!data.objects.every(item => record(item) && ['ref', 'name', 'kind', 'source'].every(key => string(item[key])))) return false;
  if (!data.hasMore) return data.next === null && data.nextOffset === null && data.offset + data.returned >= data.total;
  return data.returned > 0 && data.offset + data.returned < data.total && data.nextOffset === data.offset + data.returned &&
    record(data.next) && data.next.tool === 'list_objects' && record(data.next.args) && data.next.args.page === 'next' &&
    Object.entries(data.next.args).every(([key, value]) => key === 'page' ||
      ['query', 'kind', 'area'].includes(key) && string(value) || key === 'inView' && typeof value === 'boolean');
}

function valid(row: Receipt): boolean {
  const input = args(row.input), data = row.data;
  if (!input) return false;
  switch (topic(row)) {
    case 'summary': return record(data) && integer(data.total) && integer(data.modelMeshes) && data.modelMeshes <= data.total &&
      record(data.counts) && Object.values(data.counts).every(integer) &&
      Object.values(data.counts).reduce<number>((sum, value) => sum + (value as number), 0) === data.total && string(data.note);
    case 'actions': return Array.isArray(data) && data.every(item => record(item) && string(item.name) && string(item.domain) &&
      (typeof item.enabled === 'boolean' || item.enabled === null) && string(item.condition));
    case 'objects': return record(data) && validPage(data);
    case 'production': return (input.section === undefined || input.section === 'all') && record(data) &&
      string(data.mode) && string(data.phase) && typeof data.playing === 'boolean' && typeof data.ready === 'boolean' &&
      typeof data.active === 'boolean' && typeof data.time === 'number' && Number.isFinite(data.time) &&
      typeof data.index === 'number' && Number.isSafeInteger(data.index) && record(data.flags) &&
      Object.values(data.flags).every(value => typeof value === 'boolean') && record(data.content) && string(data.content.note) &&
      Array.isArray(data.stages) && data.stages.every(item => record(item) && string(item.id) && string(item.title)) &&
      Array.isArray(data.branches) && data.branches.every(item => record(item) && string(item.id) && string(item.title));
    case 'state': return record(data) && record(data.readiness) && typeof data.readiness.renderReady === 'boolean' &&
      typeof data.readiness.businessReady === 'boolean' && Array.isArray(data.workspaces) &&
      data.workspaces.every(item => record(item) && string(item.workspace) && typeof item.active === 'boolean') &&
      (data.selected === null || record(data.selected) && string(data.selected.ref) && string(data.selected.name)) &&
      (data.session === null || record(data.session) && string(data.session.mode));
    default: return false;
  }
}

function objectScopeMatches(input: string, row: Receipt): boolean {
  const query = args(row.input)!;
  if (Object.keys(query).some(key => !['query', 'kind', 'area', 'inView', 'offset', 'limit', 'page'].includes(key))) return false;
  const explicitKind = /\bkind\s*(?:为|是|=|:|：)\s*([a-z_]+)/i.exec(input)?.[1];
  const kinds: Array<[string, RegExp]> = [['vehicle', /车辆|\bvehicles?\b/i], ['person', /人员|\bpersons?\b/i],
    ['drone', /无人机|\bdrones?\b/i], ['robot', /机器人|\brobots?\b/i]];
  const mentioned = kinds.filter(([, pattern]) => pattern.test(input));
  if (mentioned.length > 1) return false;
  const kind = explicitKind || mentioned[0]?.[0];
  const objects = (row.data as Row).objects as Row[];
  if ((query.kind || undefined) !== kind || kind && !objects.every(item => item.kind === kind)) return false;
  // query 同时检索 ref、名称、区域及别名；名称限定不能被这个更宽的匹配范围冒充。
  if (query.query) return false;
  const inView = !/(?:不限定|不限|不限制).{0,8}视野|without.{0,12}(?:view|frustum)/i.test(input) &&
    /当前视野|镜头内|in\s+(?:the\s+)?(?:current\s+)?view/i.test(input);
  if ((query.inView === true || row.name === 'get_view_objects') !== inView) return false;
  if (/(?:不限定|不限|不限制).{0,8}视野|without.{0,12}(?:view|frustum)/i.test(input)) {
    if (query.inView === true || row.name === 'get_view_objects') return false;
  } else if (/当前视野|镜头内|in\s+(?:the\s+)?(?:current\s+)?view/i.test(input)) {
    if (query.inView !== true && row.name !== 'get_view_objects') return false;
    if (!(row.data as Row).objects || !((row.data as Row).objects as Row[]).every(item => record(item.screen) && item.screen.inView === true && item.visible === true)) return false;
  }
  const area = /\barea\s*(?:为|是|=|:|：)\s*([^，,。；;\s]+)|(?:查询|列出|读取)(?:当前|三维场景中|场景中|位于|在)*([^，,。；;\s]+?(?:区域|转运线|供料线|保障线|工序|区|线))(?:的|中|内)/.exec(input);
  const requestedArea = area?.[1] || area?.[2];
  if ((query.area || undefined) !== requestedArea || requestedArea && !objects.every(item => string(item.area) && item.area.includes(requestedArea))) return false;
  return true;
}

function format(row: Receipt, head: number | undefined): string[] {
  const data = row.data;
  switch (topic(row)) {
    case 'summary': {
      const value = data as Row, counts = Object.entries(value.counts as Row);
      return ['场景统计', `物体总数：${cell(value.total)}；模型网格数：${cell(value.modelMeshes)}；分类数：${counts.length}。`,
        ...table(['kind', '数量'], counts), '原始统计口径：', String(value.note)];
    }
    case 'actions': {
      const items = data as Row[], shown = items.slice(0, head ?? items.length);
      return [`动作总数：${items.length}；本次列出：${shown.length}。`, ...table(['名称', '所属域', 'enabled', 'condition'],
        shown.map(item => [item.name, item.domain, item.enabled, item.condition]))];
    }
    case 'objects': {
      const value = data as Row, objects = value.objects as Row[], shown = objects.slice(0, head ?? objects.length);
      return [`匹配总数：${cell(value.total)}。`,
        `当前分页：offset=${cell(value.offset)}，limit=${cell(value.limit)}，returned=${cell(value.returned)}，hasMore=${cell(value.hasMore)}，nextOffset=${cell(value.nextOffset)}。`,
        ...table(['ref', 'name', 'kind', 'source', 'area'], shown.map(item => [item.ref, item.name, item.kind, item.source, item.area])),
        value.hasMore === true ? `真实续页信息：${cell(value.next)}` : '此查询已到末页，next=null。'];
    }
    case 'production': {
      const value = data as Row, stages = value.stages as Row[], branches = value.branches as Row[];
      const state = ['mode', 'phase', 'index', 'time', 'local', 'duration', 'playing', 'active', 'ready', 'branch', 'selection', 'following', 'detailsExpanded', 'flags'];
      return ['生产流程当前状态', ...table(['字段', '实际值'], state.filter(key => value[key] !== undefined).map(key => [key, value[key]])),
        `章节数：${stages.length}。`, ...table(['id', '章节名称'], stages.map(item => [item.id, item.title])),
        `支路数：${branches.length}。`, ...table(['id', '支路名称', 'label'], branches.map(item => [item.id, item.title, item.label])),
        '原始工艺说明：', String((value.content as Row).note)];
    }
    case 'state': {
      const value = data as Row, readiness = value.readiness as Row, session = value.session;
      return ['页面状态', `渲染就绪：${cell(readiness.renderReady)}；业务就绪：${cell(readiness.businessReady)}。`,
        `活动工作台：${cell((value.workspaces as Row[]).filter(item => item.active).map(item => ({ workspace: item.workspace, process: item.process })))}`,
        `选中对象：${cell(value.selected)}`, `会话：${cell(session)}`];
    }
    default: return [];
  }
}

function unavailableSummaryResponse(input: string, rows: Receipt[]): string | null {
  const request = industrialReadRequestText(input);
  if (!/(?:(?:只|仅)(?:调用|使用|读取|查询)|\bonly\s+(?:call|use|read|query))\s*`?get_scene_summary`?\b/i.test(input) ||
      rows.some(row => topic(row) !== 'summary') || requestedHead(input) !== undefined) return null;
  const missing = new Set<string>();
  const availableRequest = request
    .replace(/组件(?:数量|总数|个数|数目|计数|数)|\b(?:components?\s+(?:count|total|number)|(?:number|count)\s+of\s+components?)\b/gi,
      field => { missing.add(field); return ''; })
    .replace(/(?:组件|场景|渲染|业务)?(?:是否)?(?:已经|已|未)?就绪(?:情况|状态|数量|数目|个数|总数|数)?|\breadiness(?:\s+(?:status|state))?\b/gi,
      field => { missing.add(field); return ''; });
  if (!missing.size || !fieldsCovered(availableRequest, new Set<Topic>(['summary']))) return null;
  // 用户限定单一接口时，缺字段只能明确报告，不能重复同一查询或把物体统计冒充组件状态。
  return ['本次成功查询的事实回执：', '', ...format(rows[rows.length - 1], undefined), '',
    `get_scene_summary 回执未提供：${[...missing].join('、')}。这些字段尚无法从本接口回执确认，未以物体总数或模型网格数代替。`,
    '本次仅整理已返回的统计；请求中的上述字段尚未取得，未重复查询或执行其他操作。'].join('\n');
}

function objectDetailResponse(input: string, rows: Receipt[]): string | null {
  const topics = requestedTopics(input), head = requestedHead(input);
  if (!/对象详情|\bget_object\b/.test(input) || rows.length !== 2 ||
      topics.size !== 1 || !topics.has('objects') || head !== undefined && head !== 1 || requestsAllObjectPages(input)) return null;
  const [list, detail] = rows;
  if (list.name !== 'list_objects' || detail.name !== 'get_object' || !valid(list) ||
      !objectScopeMatches(input, list) || !record(list.data) || !record(detail.data)) return null;
  const listArgs = args(list.input), detailArgs = args(detail.input), page = list.data;
  if (!listArgs || !detailArgs || listArgs.limit !== 1 || page.limit !== 1 || page.offset !== 0 ||
      page.returned !== 1 || !Array.isArray(page.objects) || page.objects.length !== 1 || !record(page.objects[0])) return null;
  const pageLimitPattern = /每页(?:只|仅)?(?:取|返回|读取|查询)?\s*(\d+|[零〇一二两三四五六七八九十百千万]+)(?:个|项|条)?/g;
  const pageLimits = [...input.matchAll(pageLimitPattern)];
  if (pageLimits.some(match => Number(normalizeChineseNumber(match[1])) !== 1)) return null;
  if (!fieldsCovered(input.replace(pageLimitPattern, ''), new Set<Topic>(['objects']), true)) return null;
  const listed = page.objects[0], ref = listed.ref;
  if (!string(ref) || !ref || Object.keys(detailArgs).length !== 1 || detailArgs.ref !== ref || detail.data.ref !== ref) return null;
  const fields = (value: Row) => table(['字段', '回执状态', '原值'], objectDetailFields.map(field => {
    const present = Object.prototype.hasOwnProperty.call(value, field);
    return [field, present ? value[field] === null ? 'null' : '已提供' : '缺失',
      present ? value[field] : '未提供（回执无此字段）'];
  }));
  // 前后两次查询是独立快照；保留全部原值，不为位置或尺寸差异补写原因。
  return ['本次成功查询的事实回执：', '', 'list_objects 返回的唯一对象（该次回执）：', ...fields(listed),
    '', `分页原值：${cell(Object.fromEntries(['total', 'offset', 'limit', 'returned', 'hasMore', 'nextOffset', 'next'].map(key => [key, page[key]])))}`,
    '', 'get_object 对象详情（后续独立回执）：', ...fields(detail.data)].join('\n');
}

function compile(input: string, rows: Receipt[]): string | null {
  if (!isIndustrialFactReadRequest(input) || !rows.length) return null;
  const detail = objectDetailResponse(input, rows);
  if (detail) return detail;
  if (!rows.every(valid)) return null;
  const unavailable = unavailableSummaryResponse(input, rows);
  if (unavailable) return unavailable;
  const topics = requestedTopics(input), head = requestedHead(input);
  if (head === null || !fieldsCovered(input, topics) || [...topics].some(required => !rows.some(row => topic(row) === required))) return null;
  if (/\barea\b/i.test(input) && rows.some(row => topic(row) === 'objects' &&
      !((row.data as Row).objects as Row[]).every(item => string(item.area)))) return null;
  const optionalProductionFields = ['local', 'duration', 'branch', 'selection', 'following', 'detailsExpanded'];
  if (rows.some(row => topic(row) === 'production' && optionalProductionFields.some(key =>
      new RegExp(`\\b${key}\\b`, 'i').test(input) && (row.data as Row)[key] === undefined))) return null;
  if (head !== undefined && topics.has('production')) return null;
  const selected: Array<{ row: Receipt; head?: number }> = [];
  for (const required of topics) {
    const candidates = rows.filter(row => topic(row) === required);
    if (required !== 'objects') { selected.push({ row: candidates[candidates.length - 1], head }); continue; }
    if (!candidates.every(row => objectScopeMatches(input, row))) return null;
    const filterKey = (row: Receipt) => canonical(Object.fromEntries(['query', 'kind', 'area', 'inView'].map(key =>
      [key, key === 'inView' && row.name === 'get_view_objects' ? true : args(row.input)![key] ?? null])));
    if (candidates.some(row => filterKey(row) !== filterKey(candidates[0]))) return null;
    const pages = [...new Map(candidates.map(row => [(row.data as Row).offset, row])).values()];
    let offset = 0;
    const total = (pages[0].data as Row).total as number;
    const allPages = requestsAllObjectPages(input), needed = head === undefined ? total : Math.min(head, total);
    if (allPages && head !== undefined) return null;
    for (const row of pages) {
      const page = row.data as Row;
      if (page.offset !== offset || page.total !== total) return null;
      selected.push({ row, head: allPages || head === undefined ? undefined : Math.max(0, needed - offset) });
      offset += page.returned as number;
      if (!allPages && (head === undefined || offset >= needed)) break;
    }
    if (allPages && ((pages[pages.length - 1].data as Row).hasMore !== false || offset !== total)) return null;
    if (!allPages && head !== undefined && offset < needed) return null;
  }
  return ['本次成功查询的事实回执：', ...selected.flatMap(item => ['', ...format(item.row, item.head)])].join('\n');
}

/** CHART 的 toolName/input 来自同一已成功执行的持久化步骤，不采纳脱离步骤的结果。 */
export function completedIndustrialFactResponse(input: string, feedback: unknown[]): string | null {
  const rows: Receipt[] = [];
  for (const batch of feedback) {
    if (!record(batch) || !Array.isArray(batch.results) || !batch.results.length) return null;
    for (const item of batch.results) {
      if (!record(item) || !string(item.toolName) || !record(item.input) || !record(item.result) || item.result.accepted !== true) return null;
      const name = nameOf(item.toolName);
      if (!/^(chart|w3d)\.industrial_/.test(item.toolName) || !names.has(name) || item.result.action !== name) return null;
      rows.push({ name, input: item.input, data: item.result.data });
    }
  }
  return compile(input, rows);
}

/** SDK 只接受本轮 action 与 success/params 一一配对的回执，不补造或拼接缺失结果。 */
export function completedIndustrialCapabilityFactResponse(input: string, context: unknown): string | null {
  if (!record(context) || context.runtimeOnly !== true || !record(context.scene) || !record(context.scene.industrial)) return null;
  const industrial = context.scene.industrial;
  if (!['businessProjectId', 'pageUid', 'sceneRef', 'sessionId', 'configVersion'].every(key => string(industrial[key]) && industrial[key].length > 0) ||
      !Array.isArray(context.capabilityQueryResults) || !context.capabilityQueryResults.length) return null;
  const rows: Receipt[] = [];
  for (const [round, batch] of context.capabilityQueryResults.entries()) {
    if (!record(batch) || batch.round !== round || !Array.isArray(batch.actions) || !Array.isArray(batch.results) ||
        !batch.actions.length || batch.actions.length !== batch.results.length) return null;
    for (const [index, action] of batch.actions.entries()) {
      const result = batch.results[index];
      if (!record(action) || !string(action.type) || !action.type.startsWith('industrial_') || !record(action.params) ||
          !record(result) || result.success !== true || result.action !== action.type || !record(result.params) ||
          canonical(result.params) !== canonical(action.params) || !names.has(nameOf(action.type))) return null;
      rows.push({ name: nameOf(action.type), input: action.params, data: result.data });
    }
  }
  return compile(input, rows);
}
