import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { buildComparisonBlockNodes, buildFilterBarNodes } from '@w3d/contracts/schemas';
import { insightDailyRows, insightDeviceRows, insightFilterFields } from './data';
import { insightPresentation } from '../dashboard-theme';

export function insightEmission(ctx: ModulePatchContext): ModuleEmission[] {
  const types: Partial<Record<ModulePatchContext['module']['kind'], string>> = {
    pivot: 'PivotTable', bullet: 'BulletChart', stateTimeline: 'StateTimeline',
    sceneLayers: 'SceneLayerControl', sceneViews: 'SceneViewNavigator', status: 'StatusIndicator',
    filterBar: 'Container', kpiCompare: 'IndicatorCard',
  };
  const componentType = types[ctx.module.kind];
  if (!componentType) return [];
  const { themePreset, density } = insightPresentation(ctx.theme, ctx.spacing);
  const common = { heading: ctx.module.title, themePreset, density };
  if (ctx.module.kind === 'kpiCompare') {
    return [{ keySuffix: 'comparison', componentType: 'Container', name: ctx.module.title, rect: ctx.body,
      pending: {}, children: buildComparisonBlockNodes('KpiCompareGroup', ctx.body.w, ctx.body.h, ctx.mode).map(node => ({
        keySuffix: node.key, componentType: node.componentType, name: node.name, rect: node.attr,
        pending: { ...node.option, ...common, name: ctx.module.title, unit: ctx.data.units.volume,
          dataset: ctx.mode === 'sample' ? { source: insightDailyRows(ctx) } : null },
      })) }];
  }
  if (ctx.module.kind === 'filterBar') {
    return [{ keySuffix: 'filters', componentType, name: '全局筛选栏', rect: ctx.body,
      pending: {}, children: buildFilterBarNodes(ctx.body.w, ctx.body.h, ctx.mode, ctx.module.variant==='patrolFilter'?'dashboard-patrol':'dashboard-entities').map(node => ({
        keySuffix: node.key, componentType: node.componentType, name: node.name, rect: node.attr,
        pending: node.option,
      })) }];
  }
  if (ctx.module.kind === 'sceneLayers' || ctx.module.kind === 'sceneViews') {
    // 目标由宿主在当前页确定性解析；不伪造图层、视角或相机坐标。
    return [{ keySuffix: 'control', componentType, name: ctx.module.title, rect: ctx.body,
      pending: { ...common, sceneRef: '' } }];
  }
  const rows = ctx.mode === 'sample' ? ['pivot', 'bullet'].includes(ctx.module.kind) ? insightDailyRows(ctx) : insightDeviceRows(ctx) : [];
  const pending: Record<string, unknown> = {
    ...common,
    dataMode: ctx.mode,
    dataset: ctx.mode === 'sample' ? { source: rows } : null,
    interactionScope: 'dashboard-entities',
    filterScope: 'dashboard-entities', filterFields: insightFilterFields,
    updatedAt: '',
  };
  if (ctx.module.kind === 'status') {
    Object.assign(pending, {
      entityField: 'entity', labelField: 'name', statusField: 'status', updatedAtField: ctx.module.role === 'selectedState' ? 'time' : 'updatedAt',
      requireEntitySelection: ctx.module.role === 'selectedState', timeField: 'time', timeZone: ctx.period.timeZone || 'Asia/Shanghai',
      statusRules: [
        { value: '运行', label: '运行', tone: 'normal' },
        { value: '待机', label: '待机', tone: 'normal' },
        { value: '关注', label: '关注', tone: 'warning' },
      ],
    });
  } else {
    Object.assign(pending, {
      fields: {
        entity: 'entity', category: ctx.module.kind === 'pivot' ? 'category' : 'name',
        column: 'column', value: 'value', target: 'target', status: 'status', time: 'time', start: 'start', end: 'end',
      },
      dimensions: ['category', 'name'], aggregate: 'sum',
      labels: { category: '区域', name: '设备', column: '状态', value: ctx.module.metrics[0]?.name || '总量' },
      unit: ctx.module.kind === 'stateTimeline' ? '' : ctx.data.units.volume,
      timeZone:ctx.period.timeZone || 'Asia/Shanghai',
      ...(ctx.module.kind === 'bullet' ? { groupByEntity: true } : {}),
    });
  }
  return [{ keySuffix: 'insight', componentType, name: ctx.module.title, rect: ctx.body, pending }];
}
