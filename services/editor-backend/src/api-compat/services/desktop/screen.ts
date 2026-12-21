import type { DocumentNode, SourceResolver } from './sources';

function list(input: unknown): DocumentNode[] {
  return Array.isArray(input) ? input : [];
}

// 先跟踪公共/项目接口的叶子配置，所有引用完成后再改写共享地址。
export function mapScreen(
  content: DocumentNode, page: string, resolve: SourceResolver,
  scene: (value: DocumentNode, label: string) => void,
  hasData: (value: unknown) => boolean, warnings: Set<string>,
) {
  const global = content.requestGlobalConfig || {};
  const shared = list(global.requestDataPond);
  const project = list(global.projectDataSources);
  const routes = new Map<DocumentNode, string>();
  const actions = new Map<DocumentNode, string>();
  const references = new Map<DocumentNode, string>();
  const visit = (component: DocumentNode) => {
    const option = component.option || {};
    const label = page + ' · ' + (component.name || component.chartConfig?.title || component.key || component.id);
    if (component.key === 'W3DEditor' && option.projectData) scene(option.projectData, label);
    if (component.key === 'VideoWall' && option.sourceMode === 'industrial') resolve('platform', '', label, false);
    const request = component.request || {};
    const mode = Number(request.requestDataType || 0);
    const analysis = option.biQuery?.enabled;
    if (!mode && !analysis) return;
    const reference = mode === 5 ? project.find(item => item.id === request.projectDataSourceId)
      : mode === 2 ? shared.find(item => item.dataPondId === request.requestDataPondId) : null;
    const leaf = mode === 5 ? reference?.request : mode === 2 ? reference?.dataPondRequestConfig : request;
    if (!leaf) {
      resolve('invalid', '', label, false);
      return;
    }
    let kind = Number(leaf.requestDataType || 0);
    if (mode === 2 && (!kind || (kind === 2 && !leaf.requestDataPondId))) kind = 1;
    const modelId = leaf.dataModelConfig?.modelId;
    const saved = hasData(option.dataset) && (kind !== 3 || Boolean(modelId && request.offlineModelSnapshotId === modelId));
    if (!saved) warnings.add(label + ' 没有可用的数据快照，只能实时运行');
    let route;
    if (kind === 1 && !analysis) {
      const prefix = leaf.requestHttpDefaults === undefined ? global.requestOriginUrl : leaf.requestHttpDefaults?.origin;
      const raw = String(leaf.requestUrl || '').trim();
      route = resolve('http', raw ? String(prefix || '') + raw : '', label, saved);
      if (route) routes.set(leaf, route.path);
    } else if (kind === 3 || kind === 4 || analysis) {
      route = resolve('platform', '', label, saved);
    } else {
      resolve('invalid', '', label, false);
    }
    if (!route) return;
    actions.set(component, route.id);
    if (reference) references.set(reference, route.id);
  };
  const walk = (items: unknown) => {
    for (const item of list(items)) {
      visit(item);
      walk(item.groupList);
      walk(item.childrenList);
    }
  };
  walk(content.componentList);
  for (const [leaf, route] of routes) {
    leaf.requestUrl = route;
    if (leaf.requestHttpDefaults) leaf.requestHttpDefaults.origin = '';
  }
  const keep = (value: DocumentNode) => references.has(value);
  if (global.requestDataPond) global.requestDataPond = shared.filter(keep);
  if (global.projectDataSources) global.projectDataSources = project.filter(keep);
  delete global.requestOriginUrl;
  return (saved: Set<string>) => {
    for (const [component, id] of actions) {
      if (!saved.has(id)) continue;
      const request = component.request || {};
      component.request = { requestDataType: 0, dataModelConfig: request.dataModelConfig };
      if (component.option?.biQuery?.enabled) delete component.option.biQuery;
    }
    const live = (item: DocumentNode) => !saved.has(references.get(item)!);
    if (global.requestDataPond) global.requestDataPond = global.requestDataPond.filter(live);
    if (global.projectDataSources) global.projectDataSources = global.projectDataSources.filter(live);
  };
}
