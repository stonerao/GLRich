import { aggregate, dimensionAxis, groupRows, numeric } from '../data'
import type { AnalysisOption, AnalysisRow, Palette } from '../types'
import { graphic } from 'echarts/core'
import { categoryAxisLabel, wrapChartText } from './labels'

export function matrixHeatmap(rows: AnalysisRow[], option: AnalysisOption, palette: Palette, width = 720) {
  const columns = dimensionAxis(rows, option.fields.column), categories = dimensionAxis(rows, option.fields.category)
  if (columns.length * categories.length > 4096) throw new Error('热力矩阵最多展示 4096 个单元格，请先筛选或聚合维度')
  const lower = numeric(option.thresholdMin), upper = numeric(option.thresholdMax)
  if (lower !== null && upper !== null && lower > upper) throw new Error('热力阈值下限不能大于上限')
  const grouped = groupRows(rows, [option.fields.column, option.fields.category]), measured: any[] = [], missing: any[] = []
  for (const [x, column] of columns.entries()) for (const [y, category] of categories.entries()) {
    const sourceRows = grouped.get(JSON.stringify([...JSON.parse(column.key), ...JSON.parse(category.key)]))?.rows || []
    const value = sourceRows.length && (option.aggregate === 'count' || sourceRows.every(row => numeric(row[option.fields.value]) !== null)) ? aggregate(sourceRows, option.fields.value, option.aggregate) : null
    const caption = `${category.label} · ${column.label}`, data = { name: caption, caption, sourceRows: sourceRows.length ? sourceRows : undefined, measurement: value }
    if (value === null) missing.push({ ...data, value: [x, y] })
    else measured.push({ ...data, value: [x, y, value] })
  }
  const values = measured.map(item => item.measurement as number)
  const showLabels = columns.length <= 20 && categories.length <= 20
  const categoryWidth = Math.min(120, width * .24)
  const minimum = values.length ? Math.min(...values) : 0, maximum = values.length ? Math.max(...values) : 0
  const pieces = [...(lower === null ? [] : [{ lt: lower, color: palette.warning, label: `低于 ${lower}` }]),
    { ...(lower === null ? {} : { gte: lower }), ...(upper === null ? {} : { lte: upper }), color: palette.accent, label: '范围内' },
    ...(upper === null ? [] : [{ gt: upper, color: palette.danger, label: `高于 ${upper}` }])]
  return {
    grid: { top: 20, left: 52, right: 20, bottom: 72, containLabel: true },
    xAxis: { type: 'category', data: columns.map(item => item.key), axisLabel: { ...categoryAxisLabel(width - categoryWidth, columns.length), formatter: (key: string) => columns.find(item => item.key === key)?.label || key } },
    yAxis: { type: 'category', data: categories.map(item => item.key), axisLabel: { width: categoryWidth, overflow: 'truncate', formatter: (key: string) => categories.find(item => item.key === key)?.label || key } },
    visualMap: { show: option.showLegend, seriesIndex: 0, dimension: 2, orient: 'horizontal', left: 'center', bottom: 4, ...(lower !== null || upper !== null ? { type: 'piecewise', pieces } : { type: 'continuous', min: minimum, max: maximum === minimum ? minimum + 1 : maximum }) },
    tooltip: { formatter: (params: any) => wrapChartText(`${params.data.caption}\n${params.data.measurement === null ? '— · 无完整观测' : `${params.data.measurement}${option.unit}`}\n${params.data.sourceRows?.length || 0} 条来源记录`, Math.max(24, width - 40)) },
    series: [{ type: 'heatmap', progressive: 1000, data: measured, label: { show: showLabels, formatter: (params: any) => String(params.data.measurement) }, emphasis: { itemStyle: { borderColor: palette.text, borderWidth: 2 } } },
      missingMatrixSeries(missing, palette, showLabels)],
  }
}

export function missingMatrixSeries(missing: any[], palette: Palette, showLabels: boolean) {
  return { type: 'custom', name: '无完整观测', itemStyle: { color: palette.surface, borderColor: palette.border, borderWidth: 1 }, data: missing, renderItem: (params: any, api: any) => {
        const point = api.coord([api.value(0), api.value(1)]), size = api.size([1, 1])
        const shape = graphic.clipRectByRect({ x: point[0] - size[0] / 2, y: point[1] - size[1] / 2, width: size[0], height: size[1] }, params.coordSys)
        return shape ? { type: 'group', children: [{ type: 'rect', shape, style: { fill: palette.surface, stroke: palette.border } }, ...(showLabels ? [{ type: 'text', style: { x: point[0], y: point[1], text: '—', fill: palette.muted, align: 'center', verticalAlign: 'middle' } }] : [])] } : null
      } }
}
