import { insightPresentation } from '../dashboard-theme';
import { buildAnalysisBlockNodes, buildComparisonBlockNodes, type AnalysisBusinessBlockKey } from '@w3d/contracts/schemas';
import type { ModuleEmission, ModulePatchContext } from '../dashboard-patches';
import { insightDailyRows, insightDeviceRows, insightFilterFields } from './data';
import { monitoringVariantMinimum } from './monitoring';
import { operationsVariantMinimum } from './operations';
import { businessVariantMinimum } from './business';
import { spatialVariantMinimum } from './spatial';
import { engineeringVariantMinimum } from './engineering';

export const analysisVariantMinimum: Record<string, { w: number; h: number }> = {
  ...engineeringVariantMinimum,
  biSpecialist: { w:900,h:840 },
  paretoAnalysis: { w: 900, h: 660 },
  ...monitoringVariantMinimum,
  ...operationsVariantMinimum,
  ...businessVariantMinimum,
  ...spatialVariantMinimum,
  dimensionDrill: { w: 900, h: 400 }, targetDetail: { w: 900, h: 480 }, distributionPanel: { w: 900, h: 600 },
};

export function analysisEmission(ctx: ModulePatchContext): ModuleEmission[] | null {
  const variant = ctx.module.variant || '';
  const block = ({ dimensionDrill: 'DimensionDrillPanel', targetDetail: 'TargetAchievementPanel', distributionPanel: 'DistributionAnalysis' } as Record<string, AnalysisBusinessBlockKey>)[variant];
  const type = ({ histogram: 'Histogram', boxPlot: 'BoxPlot', records: 'TablesBasic', heatmap: 'Heatmap', graph: 'Graph' } as Record<string, string>)[ctx.module.kind];
  const periodTrend = ctx.module.kind === 'trend' && variant === 'periodTrend';
  const pareto = ctx.module.kind === 'trendDual' && variant === 'paretoAnalysis';
  if (!block && !type && !periodTrend && !pareto) return null;
  const common = {
    ...insightPresentation(ctx.theme, ctx.spacing),
    dataMode: ctx.mode, dataset: ctx.mode === 'sample' ? { source: insightDailyRows(ctx) } : null,
    filterScope: 'dashboard-entities', interactionScope: 'dashboard-entities', filterFields: insightFilterFields,
    rowKey: 'record', selectionMode: 'records', unit: ctx.data.units.volume, timeZone:ctx.period.timeZone || 'Asia/Shanghai',
    recordColumns: [
      { field: 'name', title: '实体', visible: true }, { field: 'category', title: '类别', visible: true },
      { field: 'time', title: '时间', visible: true }, { field: 'value', title: '指标值', unit: ctx.data.units.volume, visible: true },
    ],
  };
  if (pareto) {
    const gap = 8, { w, h } = ctx.body;
    const operations = ctx.module.presentation === 'operations';
    const analysis = ctx.module.presentation === 'analysis';
    const sideBySide = !analysis && w >= 1400;
    const chartW = sideBySide ? Math.floor((w - gap) * (operations ? 0.54 : 0.62)) : w;
    const chartH = sideBySide ? h : Math.min(h - gap - 220, Math.floor((h - gap) * (analysis ? 0.65 : operations ? 0.6 : 0.56)));
    const records = sideBySide
      ? { x: operations ? 0 : chartW + gap, y: 0, w: w - chartW - gap, h }
      : { x: 0, y: operations ? 0 : chartH + gap, w, h: h - chartH - gap };
    const chart = { x: operations && sideBySide ? records.w + gap : 0, y: operations && !sideBySide ? records.h + gap : 0, w: chartW, h: chartH };
    return [{ keySuffix: 'pareto', componentType: 'Container', name: ctx.module.title, rect: ctx.body, pending: {}, children: [
      { keySuffix: 'chart', componentType: 'BarLine', name: ctx.module.title, rect: chart,
        pending: { ...common, heading: ctx.module.title, analysisMode: 'pareto', aggregate: 'sum', paretoThreshold: '80', fields: { entity: 'entity', category: 'category', value: 'value', time: 'time' } } },
      { keySuffix: 'records', componentType: 'TablesBasic', name: '贡献来源记录', rect: records,
        pending: { ...common, heading: '贡献来源记录', analysisMode: 'records', fields: { entity: 'entity', category: 'category', value: 'value', time: 'time' } } },
    ] }];
  }
  if (block || periodTrend) {
    const nodes = block ? buildAnalysisBlockNodes(block, ctx.body.w, ctx.body.h, ctx.mode, 'dashboard-entities', ctx.module.presentation)
      : buildComparisonBlockNodes('TrendCompare', ctx.body.w, ctx.body.h, ctx.mode);
    const children = nodes.map(node => ({ keySuffix: node.key, componentType: node.componentType, name: node.name, rect: node.attr, pending: { ...node.option, ...common } }));
    if (periodTrend) return children.map(child => ({ ...child, rect: ctx.body, pending: { ...child.pending, heading: ctx.module.title } }));
    return [{ keySuffix: 'analysis', componentType: 'Container', name: ctx.module.title, rect: ctx.body, pending: {}, children }];
  }
  if (type === 'Graph') {
    const devices = insightDeviceRows(ctx), categories = [...new Set(devices.map(row => row.category))];
    const roots = categories.map((category,index) => ({entity:`sample-group-${index+1}`,name:category,category,time:ctx.period.end}));
    const nodes = [...roots,...devices.map(row=>({...row,parent:roots.find(root=>root.category===row.category)!.entity}))];
    return [{keySuffix:'relationships',componentType:'Graph',name:ctx.module.title,rect:ctx.body,pending:{...common,heading:ctx.module.title,analysisMode:'entities',selectionMode:'entities',unit:'',rowKey:'entity',fields:{entity:'entity',category:'category',time:'time'},dataset:ctx.mode==='sample'?{source:nodes,links:[]}:null}}];
  }
  return [{ keySuffix: 'records', componentType: type, name: ctx.module.title, rect: ctx.body,
    pending: { ...common, heading: ctx.module.title, ...(type === 'TablesBasic' ? { analysisMode: 'records' } : type === 'Heatmap' ? { analysisMode: 'matrix' } : {}),
      fields: { entity: 'entity', category: 'category', column: 'name', time: 'time', value: 'value' } } }];
}
