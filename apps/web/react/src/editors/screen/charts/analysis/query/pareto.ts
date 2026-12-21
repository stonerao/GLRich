import { biFilterSchema, measureBIStatistics } from '@w3d/contracts/schemas'
import type { BIFilter } from '@w3d/contracts/schemas'
import type { AnalysisOption } from '../types'
import { labelOf } from '../data'
import { rankPareto } from '../charts/pareto'
import type { BIAggregateResult } from './model'

export function paretoQueryModel(result: BIAggregateResult, option: AnalysisOption) {
  if (!['sum', 'count'].includes(result.aggregate) || result.aggregate !== option.aggregate)
    throw new Error('帕累托只支持非负数值求和或原始记录计数')
  if (
    result.dimensions.length !== 1 ||
    result.dimensions[0] !== option.fields.category ||
    (result.aggregate !== 'count' && result.metric !== option.fields.value)
  )
    throw new Error('帕累托响应与当前类别或度量字段不一致')
  if (
    result.aggregate === 'sum' &&
    result.total.rows &&
    (result.total.valid !== result.total.rows || result.total.min === null || result.total.min < 0)
  )
    throw new Error('帕累托贡献需要完整的非负数值；缺测与负值不能作为零或从总计中略去')
  const labels = result.groups.map((group) => labelOf(group.values[0]))
  const counts = new Map<string, number>()
  labels.forEach((label) => counts.set(label, (counts.get(label) || 0) + 1))
  const items = result.groups.map((group, index) => {
    const value = measureBIStatistics(group.statistics, result.aggregate)
    if (value === null) throw new Error('帕累托贡献需要完整的非负数值；缺测不能作为零或从总计中略去')
    const nativeValue = group.values[0],
      label = labels[index]
    return {
      key: JSON.stringify([typeof nativeValue, nativeValue]),
      label:
        counts.get(label)! > 1 ? `${label}（${nativeValue === null ? 'null' : typeof nativeValue}）` : label,
      value,
      nativeValue,
      count: group.statistics.rows
    }
  })
  return rankPareto(items, option, result.total.rows)
}

export function paretoQuerySelection(
  model: ReturnType<typeof paretoQueryModel>,
  categoryField: string,
  key: string
): { label: string; filters: BIFilter[] } | null {
  if (!key) return null
  const items =
    key === '@threshold'
      ? model.cutIndex < 0
        ? []
        : model.items.slice(0, model.cutIndex + 1)
      : model.items.filter((item) => item.key === key)
  if (!items.length) return null
  return {
    label: key === '@threshold' ? `累计达到 ${model.threshold}% 的 ${items.length} 类` : items[0].label,
    filters: [
      biFilterSchema.parse({
        field: categoryField,
        operator: 'values',
        values: items.map((item) => item.nativeValue)
      })
    ]
  }
}
