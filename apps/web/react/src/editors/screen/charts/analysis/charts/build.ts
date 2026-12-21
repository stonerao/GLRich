import { histogram, boxPlot, calendarHeatmap, cohortMatrix } from './statistics'
import { hierarchy, type HierarchyPath } from './hierarchy'
import { intervals, rangeBand } from './temporal'
import { ganttChart } from './gantt'
import { energyFlow, energyCostTrend } from '../energy/charts'
import { matrixHeatmap } from './heatmap'
import { entityGraph } from './graph'
import { paretoChart, paretoModel } from './pareto'
import { numeric } from '../data'
import { insightThemes } from '../themes'
import { wrapChartText } from './labels'
import type { AnalysisKind, AnalysisOption, AnalysisRow, AnalysisStatistics } from '../types'
import type { EChartsOption } from 'echarts'

export function buildAnalysisChart(kind: AnalysisKind, rows: AnalysisRow[], option: AnalysisOption, path: HierarchyPath = [], sourceRows = rows, statistics?: AnalysisStatistics, width = 720, height = 420): EChartsOption {
  const palette = insightThemes[option.themePreset] || insightThemes['bi-light']
  let content: Record<string, any> = {}
  switch (kind) {
    case 'Heatmap': content = matrixHeatmap(rows, option, palette, width); break
    case 'Graph': content = entityGraph(rows, option, palette, width); break
    case 'Sankey': content = energyFlow(rows, option); break
    case 'BarLine': content = energyCostTrend(rows, option); break
    case 'Pareto': content = paretoChart(paretoModel(rows, option), palette, option); break
    case 'Histogram': content = histogram(rows, option); break
    case 'BoxPlot': content = boxPlot(rows, option, width); break
    case 'CalendarHeatmap': content = calendarHeatmap(rows, option, statistics); break
    case 'CohortMatrix': content = cohortMatrix(rows, option, palette); break
    case 'Sunburst': content = hierarchy(rows, option, false, path, statistics, width, height); break
    case 'ContributionTree': content = hierarchy(rows, option, true, path, statistics, width); break
    case 'StateTimeline': content = intervals(rows, option, palette, false, width); break
    case 'GanttChart': content = option.ganttFields?.task ? ganttChart(rows, option, palette, sourceRows).option : intervals(rows, option, palette, true, width); break
    case 'RangeBandChart': content = rangeBand(rows, option); break
    case 'ParallelCoordinates': {
      if (option.metrics.length < 2 || option.metrics.length > 12 || new Set(option.metrics).size !== option.metrics.length) throw new Error('平行坐标需要 2～12 个不重复的数值指标轴')
      content = {
      grid: undefined, xAxis: undefined, yAxis: undefined,
      parallel: { left: 48, right: 48, top: 40, bottom: 40, parallelAxisDefault: { type: 'value', nameTextStyle: { color: palette.text }, axisLabel: { color: palette.muted }, axisLine: { lineStyle: { color: palette.border } } } },
      parallelAxis: option.metrics.map((field, dim) => ({ dim, name: option.labels[field] || field,
        nameTruncate: { maxWidth: Math.min(80, (width - 96) / (option.metrics.length - 1) - 12) },
        tooltip: { show: true, formatter: () => wrapChartText(option.labels[field] || field, Math.max(24, width - 40)) } })),
      series: [{ type: 'parallel', lineStyle: { width: 1, opacity: .45 }, data: rows.map(row => ({ value: option.metrics.map(field => numeric(row[field])), sourceRows: [row] })) }]
    }; break }
  }
  return {
    animation: false, color: palette.colors, backgroundColor: 'transparent', textStyle: { color: palette.text, fontFamily: 'sans-serif' },
    grid: { top: 40, bottom: kind === 'CohortMatrix' ? 60 : 32, left: 52, right: 24, containLabel: true },
    legend: { show: option.showLegend, type: 'scroll', top: 0, textStyle: { color: palette.muted } },
    ...content,
    ...(content.xAxis ? { xAxis: { ...content.xAxis, axisLabel: { color: palette.muted, ...content.xAxis.axisLabel }, axisLine: { lineStyle: { color: palette.border } } } } : {}),
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, backgroundColor: palette.surface, borderColor: palette.border, textStyle: { color: palette.text }, ...content.tooltip },
    ...(content.yAxis ? { yAxis: Array.isArray(content.yAxis) ? content.yAxis.map((axis: any) => ({ ...axis, axisLabel: { color: palette.muted, ...axis.axisLabel }, nameTextStyle: { color: palette.muted }, splitLine: { lineStyle: { color: palette.border }, ...axis.splitLine } })) : { ...content.yAxis, axisLabel: { color: palette.muted, ...content.yAxis.axisLabel }, splitLine: { lineStyle: { color: palette.border }, ...content.yAxis.splitLine } } } : {}),
    ...(content.visualMap ? { visualMap: { ...content.visualMap, textStyle: { color: palette.muted }, inRange: { color: [palette.surface, palette.accent] } } } : {})
  } as EChartsOption
}
