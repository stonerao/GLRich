import type { AnalysisKind, AnalysisOption } from './types'

export const fieldLabels: Record<keyof AnalysisOption['fields'], string> = {
  entity: '实体标识', category: '分类／对象名称', column: '列维度', value: '数值／人数', target: '目标',
  time: '时间', start: '开始时间', end: '结束时间', status: '状态', lower: '下限', upper: '上限',
  cohort: '队列', period: '观察期', denominator: '同期分母'
}
export const analysisFields: Record<AnalysisKind, Array<keyof AnalysisOption['fields']>> = {
  Heatmap: ['entity', 'category', 'column', 'value'],
  Graph: ['entity', 'category', 'status'],
  Sankey: ['entity', 'value'], BarLine: ['entity', 'time', 'value', 'denominator', 'target'],
  Pareto: ['entity', 'category', 'value'],
  PivotTable: ['entity', 'category', 'column', 'value'], Histogram: ['entity', 'value'], BoxPlot: ['entity', 'category', 'value'],
  Sunburst: ['entity', 'value'], CalendarHeatmap: ['entity', 'time', 'value'], ParallelCoordinates: ['entity'],
  BulletChart: ['entity', 'category', 'value', 'target', 'lower', 'upper'], RangeBandChart: ['entity', 'time', 'value', 'lower', 'upper'],
  GanttChart: ['entity', 'category', 'start', 'end', 'status'], StateTimeline: ['entity', 'category', 'start', 'end', 'status'],
  CohortMatrix: ['cohort', 'period', 'value', 'denominator'], ContributionTree: ['entity', 'value']
}
