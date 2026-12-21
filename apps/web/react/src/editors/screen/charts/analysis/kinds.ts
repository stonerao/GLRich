import type { AnalysisKind } from './types';
import type { DataRecord } from '@w3d/screen-core';

export const analysisKinds = new Set<AnalysisKind>(['Histogram', 'BoxPlot', 'CalendarHeatmap', 'CohortMatrix', 'ContributionTree', 'GanttChart', 'ParallelCoordinates', 'RangeBandChart', 'StateTimeline', 'Sunburst', 'PivotTable', 'BulletChart']);
export const hybridModes: Record<string, { value: string; label: string; kind: AnalysisKind | null }[]> = {
    Graph: [{ value: 'legacy', label: '原有关系图', kind: null }, { value: 'entities', label: '只读实体关系与导航', kind: 'Graph' }],
    Heatmap: [{ value: 'legacy', label: '原有热力图', kind: null }, { value: 'matrix', label: '业务矩阵与明细联动', kind: 'Heatmap' }],
    Sankey: [{ value: 'legacy', label: '原始节点与连线', kind: null }, { value: 'energy', label: '能源分配明细', kind: 'Sankey' }],
    BarLine: [{ value: 'legacy', label: '原始双轴配置', kind: null }, { value: 'energy', label: '能源与费用明细', kind: 'BarLine' }, { value: 'pareto', label: '帕累托累计贡献', kind: 'Pareto' }]
};
export function componentAnalysisKind(key: string, option: DataRecord = {}): AnalysisKind | null {
    return Object.hasOwn(hybridModes, key) ? hybridModes[key].find(mode => mode.value === option.analysisMode)?.kind || null : analysisKinds.has(key as AnalysisKind) ? key as AnalysisKind : null;
}
