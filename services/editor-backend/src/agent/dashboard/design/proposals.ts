import type { SemanticModule } from '../dashboard-semantic-plan';
import { analysisVariantMinimum } from '../modules/analysis';
import type {
  DashboardDraftComponent,
  DashboardDraftEnvelope,
} from '../dashboard-layout-compiler';
import type { DesignVariant } from './types';

export const DESIGN_VARIANTS: Array<{
  variant: DesignVariant;
  name: string;
  reason: string;
}> = [
  {
    variant: 'overview',
    name: '全局总览',
    reason: '指标置顶，趋势和分布均衡排列，适合管理层快速掌握全局。',
  },
  {
    variant: 'analysis',
    name: '趋势分析',
    reason: '趋势图加宽并优先展示，对比与构成紧随，适合分析变化原因。',
  },
  {
    variant: 'operations',
    name: '运行监控',
    reason: '明细与排序优先展示，趋势作为辅助，适合值班监控与定位问题。',
  },
];

/** 变体只在语义定稿后生效，模型不控制权重和位置。 */
export function applyDesignVariant(
  modules: SemanticModule[],
  variant?: DesignVariant,
  layout: 'standard'|'digital-twin' = 'standard',
): SemanticModule[] {
  if (!variant || variant === 'overview') return modules;
  const fixed = modules.filter((module) =>
    ['title', 'infoBar', 'metricRow', 'filterBar'].includes(module.kind),
  );
  const content = modules.filter((module) => !fixed.includes(module));
  const order =
    variant === 'analysis'
      ? ['trend', 'trendDual', 'sceneTime', 'gantt', 'pivot', 'heatmap', 'histogram', 'boxPlot', 'bullet', 'kpiCompare', 'stateTimeline', 'share', 'compare', 'gauge', 'ranking', 'records', 'table', 'status', 'entityTree', 'videoWall', 'sceneLayers', 'sceneViews', 'eventFeed', 'sceneToolbar']
      : ['eventFeed', 'scrollRecords', 'entityTree', 'videoWall', 'statusMatrix', 'records', 'status', 'stateTimeline', 'table', 'ranking', 'kpiCompare', 'gauge', 'bullet', 'pivot', 'heatmap', 'histogram', 'boxPlot', 'compare', 'share', 'gantt', 'sceneTime', 'trendDual', 'trend', 'sceneLayers', 'sceneViews', 'sceneToolbar'];
  const rank=(kind:string)=>order.includes(kind)?order.indexOf(kind):order.length;
  if(layout==='digital-twin'){
    const headers=modules.filter(module=>['title','infoBar'].includes(module.kind));
    const body=modules.filter(module=>!headers.includes(module));
    const columns=[body.filter((_,i)=>i%2===0),body.filter((_,i)=>i%2===1)];
    // 保留每列已验证的最小高度组合；等长列可镜像，分析方案在列内重排。
    const score=(module:SemanticModule)=>module.kind==='filterBar'?-2:module.kind==='metricRow'?-1:rank(module.kind);
    columns.forEach(column=>column.sort((a,b)=>score(a)-score(b)));
    if(variant==='analysis')for(const column of columns){const first=column.findIndex(module=>!['filterBar','metricRow'].includes(module.kind));if(first>=0)column[first]={...column[first],weight:column[first].weight*1.35};}
    if(variant==='operations'&&columns[0].length===columns[1].length)columns.reverse();
    const interleaved:SemanticModule[]=[];
    for(let i=0;i<Math.max(...columns.map(column=>column.length));i++)for(const column of columns)if(column[i])interleaved.push({...column[i],presentation:variant});
    return [...headers,...interleaved];
  }
  content.sort(
    (left, right) => rank(left.kind) - rank(right.kind),
  );
  return [
    ...fixed,
    ...content.map((module, index) => ({
      ...module,
      presentation: variant,
      span: analysisVariantMinimum[module.variant] ? module.span : index === 0 ? 2 : 1,
      weight: index === 0 ? Math.max(module.weight, 1.4) : module.weight,
    })),
  ];
}

export function designSignature(envelope: DashboardDraftEnvelope): string {
  const visit = (items: DashboardDraftComponent[]): unknown[] =>
    items.map((item) => {
      const series = item.option.series as
        Array<Record<string, unknown>> | undefined;
      return [
        item.name,
        item.componentType,
        item.attr,
        Array.isArray(series)
          ? series.map((entry) => ({
              type: entry.type,
              smooth: entry.smooth,
              step: entry.step,
              area: entry.areaStyle,
              radius: entry.radius,
              stack: entry.stack,
            }))
          : null,
        visit(item.children || []),
      ];
    });
  return JSON.stringify(visit(envelope.draft.components));
}

/** 保留版式时用图表形态产生差异，不改变指标、数值和层级。 */
export function varyPresentation(
  envelope: DashboardDraftEnvelope,
  variant: DesignVariant,
): DashboardDraftEnvelope {
  const result = structuredClone(envelope);
  const visit = (items: DashboardDraftComponent[]) =>
    items.forEach((item) => {
      for (const option of [item.option, item.sampleOption].filter(
        Boolean,
      ) as Record<string, unknown>[]) {
        const series = option.series as
          Array<Record<string, unknown>> | undefined;
        if (Array.isArray(series))
          series.forEach((entry) => {
            if (entry.type === 'line') {
              entry.smooth = variant === 'analysis';
              entry.areaStyle =
                variant === 'analysis' ? { opacity: 0.18 } : { opacity: 0 };
              entry.step = variant === 'operations' ? 'end' : false;
            }
            if (entry.type === 'pie')
              entry.radius =
                variant === 'analysis'
                  ? ['0%', '65%']
                  : variant === 'operations'
                    ? ['58%', '72%']
                    : ['42%', '70%'];
          });
      }
      visit(item.children || []);
    });
  visit(result.draft.components);
  return result;
}
