import type { BIFilter } from '@w3d/contracts/schemas'
import type { AnalysisOption } from '../types'
import { labelOf } from '../data'
import { boxPlotTooltip, categoryAxisLabel, wrapChartText } from '../charts/labels'
import { insightThemes } from '../themes'
import type { BIBoxPlotResult, BIQuerySelection } from './model'

export function boxPlotLabels(result: BIBoxPlotResult) {
  const labels = result.groups.map(group => result.category ? labelOf(group.value) : '全部样本')
  const counts = new Map<string, number>()
  for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1)
  return labels.map((label, index) => counts.get(label)! > 1
    ? `${label}（${JSON.stringify(result.groups[index].value)}）` : label)
}

export function boxPlotSelection(result: BIBoxPlotResult, groupIndex: number, point?: BIBoxPlotResult['points'][number], outside = false) {
  const index = result.groups.findIndex(group => group.groupIndex === groupIndex)
  if (index < 0) return null
  return groupSelection(result, result.groups[index], boxPlotLabels(result)[index], point, outside)
}

export function boxPlotObservedSelection(result: BIBoxPlotResult, selection: BIQuerySelection | null) {
  const category = selection?.filters.find(item => item.field === result.category && item.operator === 'values')
  const group = !selection ? undefined : !result.category ? result.groups[0]
    : category?.operator === 'values' ? result.groups.find(item => Object.is(item.value, category.values[0])) : undefined
  const numeric = selection?.filters.find(item => item.operator === 'numericRange' && item.field === result.metric)
  const pointIndex = numeric?.operator === 'numericRange' ? result.points.findIndex(point => point.groupIndex === group?.groupIndex &&
    point.nativeValue === numeric.bounds[0] && numeric.bounds[0] === numeric.bounds[1]) : -1
  const fences = selection?.filters.find(item => item.operator === 'outside' && item.field === result.metric)
  const outside = fences?.operator === 'outside' && !!group?.fences && group.fences[0] === fences.bounds[0] && group.fences[1] === fences.bounds[1]
  return { group, pointIndex, outside }
}

function groupSelection(result: BIBoxPlotResult, group: BIBoxPlotResult['groups'][number], label: string, point?: BIBoxPlotResult['points'][number], outside = false) {
  const filters: BIFilter[] = result.category ? [{ field: result.category, operator: 'values', values: [group.value] }] : []
  if (point) filters.push({ field: result.metric, operator: 'numericRange', bounds: [point.nativeValue, point.nativeValue] })
  else if (outside && group.fences) filters.push({ field: result.metric, operator: 'outside', bounds: group.fences })
  return { label: point ? `${label} · 数值 ${point.nativeValue}（原分布 ${point.count} 条）` : outside ? `${label} · 基于原分布的离群范围` : label, filters }
}

export function boxPlotQueryChart(result: BIBoxPlotResult, unit: string, theme: AnalysisOption['themePreset'], width = 720) {
  const palette = insightThemes[theme] || insightThemes['bi-light'], labels = boxPlotLabels(result)
  const indices = new Map(result.groups.map((group, index) => [group.groupIndex, index]))
  const axis = { axisLabel: { color: palette.muted }, axisLine: { lineStyle: { color: palette.border } }, nameTextStyle: { color: palette.muted } }
  return {
    animation: false, backgroundColor: 'transparent', textStyle: { color: palette.text },
    tooltip: { renderMode: 'richText', confine: true, backgroundColor: palette.surface, borderColor: palette.border, textStyle: { color: palette.text },
      formatter: (params: { seriesType: string; data: { name: string; value: Array<number | null> } }) => params.seriesType === 'boxplot' ? boxPlotTooltip(params.data.name, params.data.value, unit, Math.max(24, width - 40)) : wrapChartText(params.data.name, Math.max(24, width - 40)) },
    grid: { left: 48, right: 18, top: 28, bottom: result.groups.length > 20 ? 86 : 48, containLabel: true },
    dataZoom: result.groups.length > 20 ? [{ type: 'inside', xAxisIndex: 0, startValue: 0, endValue: 19 }, { type: 'slider', xAxisIndex: 0, height: 16, bottom: 14, startValue: 0, endValue: 19 }] : [],
    xAxis: { ...axis, type: 'category', data: labels, axisLabel: { ...axis.axisLabel, ...categoryAxisLabel(width, Math.min(20, labels.length)) } },
    yAxis: { ...axis, type: 'value', name: unit, scale: true, splitLine: { lineStyle: { color: palette.border } } },
    series: [
      { name: 'Type 7 / 1.5 IQR', type: 'boxplot', itemStyle: { color: palette.surface, borderColor: palette.accent }, data: result.groups.map((group, index) => ({
        name: labels[index], value: [group.lowerWhisker, group.q1, group.median, group.q3, group.upperWhisker], querySelection: groupSelection(result, group, labels[index])
      })) },
      { name: '离群数值（同值合并）', type: 'scatter', itemStyle: { color: palette.colors[1] || palette.accent }, data: result.points.map(point => {
        const index = indices.get(point.groupIndex)!
        return { name: `${labels[index]} · ${point.nativeValue} · ${point.count} 条`, value: [index, point.value], querySelection: groupSelection(result, result.groups[index], labels[index], point) }
      }) }
    ]
  }
}
