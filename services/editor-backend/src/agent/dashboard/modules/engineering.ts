import { buildFilterBarNodes, buildGeofenceSample, buildProcessDiagramSample } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightPresentation } from '../dashboard-theme';

export const engineeringVariantMinimum = { geofenceFilter: { w: 320, h: 56 }, processFilter: { w: 320, h: 56 } };

export function engineeringEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  const kind = ctx.module.kind, variant = ctx.module.variant || '';
  if (!['geofence', 'processDiagram'].includes(kind) && !['geofenceNavigation', 'geofenceRecords', 'processNavigation', 'processRecords', 'geofenceFilter', 'processFilter'].includes(variant)) return null;
  const fence = kind === 'geofence' || variant.startsWith('geofence');
  const scope = fence ? 'dashboard-geofence' : 'dashboard-process';
  const fields = { entity: 'entity', parent: 'parent', name: 'name', category: 'category', status: 'status', time: 'time', eventId: 'record', message: 'message', fence: 'fence' };
  const common = { ...insightPresentation(ctx.theme, ctx.spacing), heading: ctx.module.title, dataMode: ctx.mode, interactionScope: scope, filterScope: scope, timeScope: `${scope}-time`, timeZone: ctx.period.timeZone || 'Asia/Shanghai', fields, sceneRef: '' };
  if (kind === 'filterBar') {
    const width = Math.floor((ctx.body.w - 8) * 0.75);
    const nodes = buildFilterBarNodes(ctx.body.w, ctx.body.h, ctx.mode, scope).filter(node => ['entity', 'reset'].includes(node.key));
    return [{ keySuffix: 'filters', componentType: 'Container', name: ctx.module.title, rect: ctx.body, pending: {}, children: nodes.map(node => ({ keySuffix: node.key, componentType: node.componentType, name: node.name, rect: { x: node.key === 'entity' ? 0 : width + 8, y: 8, w: node.key === 'entity' ? width : ctx.body.w - width - 8, h: 40 }, pending: { ...node.option, ...insightPresentation(ctx.theme, ctx.spacing) } })) }];
  }
  const sampleProcess = buildProcessDiagramSample(), sampleFence = buildGeofenceSample(Date.parse(ctx.period.start));
  const data = (rows: Record<string, unknown>[]) => ctx.mode === 'sample' ? { source: rows } : null;
  let componentType: string, option: Record<string, unknown>;
  if (kind === 'geofence') {
    componentType = 'GeofencePanel';
    option = { ...common, dataset: ctx.mode === 'sample' ? sampleFence : null, eventSource: 'positions', currentFence: ctx.mode === 'sample' ? sampleFence.source[0].fence : null, currentEvent: '' };
  } else if (kind === 'processDiagram') {
    componentType = 'ProcessDiagram';
    option = { ...common, dataset: data(sampleProcess.dataset.source), graph: ctx.mode === 'sample' ? sampleProcess.graph : { nodes: [], edges: [], rules: { allowCycles: false, allowSelfConnections: false, propagation: { enabled: false, sourceValues: [], stopValues: [] } } }, currentNode: null, currentEdge: null, showPortLabels: true };
  } else {
    const latest = new Map<string, (typeof sampleFence.source)[number]['positions'][number]>();
    for (const row of sampleFence.source[0].positions) latest.set(row.entity, row);
    const rows = fence ? [...latest.values()].map(row => ({ record: row.entity, entity: row.entity, name: row.name, time: row.at, x: row.point[0], y: row.point[1] })) : sampleProcess.dataset.source.map(row => ({ ...row, record: row.entity, time: ctx.period.start }));
    componentType = variant.endsWith('Navigation') ? 'EntityTree' : 'TablesBasic';
    option = { ...common, dataDomain: fence ? 'geofence-entity' : 'process-device', dataset: data(rows) };
    if (componentType === 'TablesBasic') Object.assign(option, { analysisMode: 'records', rowKey: 'record', selectionMode: 'entities', filterFields: { entity: 'entity', label: 'name', time: 'time' }, recordColumns: [{ field: 'name', title: '实体', visible: true }, { field: 'time', title: '来源时间', visible: true }, ...(fence ? [{ field: 'x', title: '平面 X（m）', visible: true }, { field: 'y', title: '平面 Y（m）', visible: true }] : [{ field: 'status', title: '来源状态', visible: true }])] });
  }
  return [{ keySuffix: 'engineering', componentType, name: ctx.module.title, rect: ctx.body, pending: option }];
}
