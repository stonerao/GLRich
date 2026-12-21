import { completeAggregate, dimensionAxis, filterDimensionPath, formatNumber, numeric } from '../data'
import type { AnalysisOption, AnalysisRow, AnalysisStatistics } from '../types'
import { wrapChartText } from './labels'
import { insightThemes } from '../themes'

interface AnalysisNode {
  id: string
  name: string
  value: number | null
  sourceRows: AnalysisRow[]
  children?: AnalysisNode[]
  hierarchyPath: HierarchyPath
  observedValue: number | null
  sourceCount: number
  selectionValue?: unknown
}

export type HierarchyPath = Array<{ field: string; value: unknown }>

function nodes(rows: AnalysisRow[], dimensions: string[], option: AnalysisOption, path: HierarchyPath, statistics?: AnalysisStatistics): AnalysisNode[] {
  if (!dimensions.length) return []
  return dimensionAxis(rows, dimensions[0]).map(group => {
    const hierarchyPath = [...path, { field: dimensions[0], value: group.value }], value = statistics ? statistics.measure(group.rows) : completeAggregate(group.rows, option.fields.value, option.aggregate)
    return { id: JSON.stringify(hierarchyPath), name: group.label, value, observedValue: value, sourceRows: group.rows, sourceCount: statistics ? statistics.count(group.rows) : group.rows.length, hierarchyPath, selectionValue: group.value,
      ...(dimensions.length > 1 ? { children: nodes(group.rows, dimensions.slice(1), option, hierarchyPath, statistics) } : {}) }
  })
}

export function hierarchy(rows: AnalysisRow[], option: AnalysisOption, tree: boolean, path: HierarchyPath = [], statistics?: AnalysisStatistics, width = 720, height = 420) {
  if (!option.dimensions.length || new Set(option.dimensions).size !== option.dimensions.length) throw new Error('请声明不重复的逐级维度')
  if (!tree && !['sum', 'count'].includes(option.aggregate)) throw new Error('旭日图只支持可加总的求和或计数；均值请使用指标分解树')
  const source = filterDimensionPath(rows, path)
  if (path.length && !source.length) throw new Error('当前筛选下没有该层级记录，请返回上层')
  if (!tree && option.aggregate !== 'count' && (statistics ? !statistics.complete(source) : source.some(row => numeric(row[option.fields.value]) === null))) throw new Error('旭日图需要完整的可加总观测；缺测请查看明细或指标分解树')
  if (!tree && option.aggregate !== 'count' && (statistics ? (statistics.minimum(source) ?? 0) < 0 : source.some(row => (numeric(row[option.fields.value]) ?? 0) < 0))) throw new Error('旭日图的原始观测不能为负数')
  const data = nodes(source, option.dimensions.slice(path.length), option, path, statistics)
  const validate = (items: AnalysisNode[]) => items.forEach(node => {
    if (!tree && node.value !== null && node.value < 0) throw new Error('旭日图的构成值不能为负数')
    if (node.children) validate(node.children)
  })
  validate(data)
  const rootValue = statistics ? statistics.measure(source) : completeAggregate(source, option.fields.value, option.aggregate)
  const label = (params: any) => `${params.data.name}\n${formatNumber(params.data.observedValue)}`
  const labelWidth = Math.max(24, Math.min(160, (width - 48) / 3))
  return {
    grid: undefined, xAxis: undefined, yAxis: undefined,
    ...(!tree && rootValue === 0 ? { graphic: { type: 'text', left: 'center', top: 'middle', style: { text: '总计为 0，构成比例未定义', fontSize: 12, fill: (insightThemes[option.themePreset] || insightThemes['bi-light']).muted } } } : {}),
    tooltip: { formatter: (params: any) => `${wrapChartText(params.data.name, Math.max(24, width - 40))}\n${formatNumber(params.data.observedValue)}${option.unit}\n${params.data.sourceCount} 条来源记录${params.data.observedValue === null ? '\n含缺测，不能报告部分汇总' : ''}` },
    series: [tree
      ? { type: 'tree', top: 24, bottom: 24, left: labelWidth + 16, right: labelWidth + 16, roam: true, expandAndCollapse: true, initialTreeDepth: 2, symbolSize: 8,
          label: { position: 'left', width: labelWidth, overflow: 'truncate', lineHeight: 16, formatter: label }, leaves: { label: { position: 'right' } },
          data: [{ id: JSON.stringify(path), name: path.length ? String(path[path.length - 1].value ?? '未分类') : option.heading, value: rootValue, observedValue: rootValue, sourceRows: source, sourceCount: statistics ? statistics.count(source) : source.length, hierarchyPath: path, children: data }] }
      : { type: 'sunburst', radius: [0, '90%'], nodeClick: false, sort: null, emphasis: { focus: 'ancestor' }, label: { rotate: 'radial', minAngle: 10, width: Math.max(16, Math.min(width, height) * .45 / Math.max(1, option.dimensions.length - path.length) - 12), overflow: 'truncate' }, data }]
  }
}
