import type { InsightFilterField } from '../filters/model'
import type { InsightFilter } from '../filters/model'
import { biQueryRequestSchema, type BIQueryRequest } from '@w3d/contracts/schemas'
import { queryIdentity, queryScopeFilters, type BIQueryOption, type BIQuerySelection, type InsightQuerySource } from './model'
import type { InsightTimeMessage } from '../scope'

export type SelectQueryOption = Pick<BIQueryOption, 'biQuery' | 'filterFields' | 'fields' | 'filterScope' | 'timeZone' | 'timeFilter' | 'rowKey'> & {
  filterField?: InsightFilterField
  pageSize?: number
}

export function directSelectValuesRequest(
  option: SelectQueryOption,
  filters: Record<string, InsightFilter>,
  selections: Record<string, BIQuerySelection>,
  time: InsightTimeMessage | null | undefined,
  input: { search: string; page: number; excludeId: string }
): Extract<BIQueryRequest, { kind: 'values' }> {
  const query = option.biQuery
  if (!query?.enabled || !query.accessCode) throw new Error('请选择远程候选的数据接入')
  const field = option.filterField && option.filterFields?.[option.filterField]
  if (!field || option.filterField === 'time') throw new Error('请映射远程候选的实体、类别或状态值字段')
  const identity = queryIdentity(option)
  const shared = queryScopeFilters(option, Object.fromEntries(Object.entries(filters).filter(([id]) => id !== input.excludeId)), time)
  for (const [id, selection] of Object.entries(selections)) {
    if (id !== input.excludeId && selection.identity === identity) shared.push(...selection.filters)
  }
  const result = biQueryRequestSchema.safeParse({
    kind: 'values', accessCode: query.accessCode, params: query.params, filters: shared,
    field, ...(option.filterFields?.label ? { labelField: option.filterFields.label } : {}),
    timeZone: option.timeZone, search: input.search, page: input.page, pageSize: option.pageSize ?? 20
  })
  if (!result.success) throw new Error('远程候选字段、参数或分页配置无效，请检查已保存的数据接入')
  return result.data as Extract<BIQueryRequest, { kind: 'values' }>
}

export type QueryValue = string | number | boolean | null
export function selectMultiplicity(value: QueryValue | QueryValue[] | undefined, input: { multiple: boolean; selected: boolean; showAll: boolean }) {
  const values = Array.isArray(value) ? value : value !== undefined && input.selected ? [value] : []
  if (input.multiple) return { value: values, selected: values.length > 0 }
  return values.length === 1 ? { value: values[0], selected: true } : { value: input.showAll ? '' : null, selected: false }
}
export function queryOptionKey(value: QueryValue) {
  return JSON.stringify(['bi-value', value])
}
export function queryOptionLabel(value: QueryValue) {
  return value === null
    ? '未分类（缺失）'
    : value === ''
      ? '空文本'
      : typeof value === 'boolean'
        ? value
          ? '是'
          : '否'
        : String(value)
}
export function queryOptionSelection(input: unknown) {
  const decode = (value: unknown): QueryValue => {
    if (typeof value !== 'string') throw new Error('筛选候选引用无效')
    const parsed = JSON.parse(value)
    if (
      !Array.isArray(parsed) ||
      parsed.length !== 2 ||
      parsed[0] !== 'bi-value' ||
      (parsed[1] !== null && !['string', 'number', 'boolean'].includes(typeof parsed[1]))
    )
      throw new Error('筛选候选引用无效')
    return parsed[1]
  }
  if (input === null || input === undefined || input === '') return { value: null, selected: false }
  if (Array.isArray(input))
    return input.includes('') ? { value: [], selected: false } : { value: input.map(decode), selected: !!input.length }
  return { value: decode(input), selected: true }
}

export function resolveQueryFilterSource(
  sources: Record<string, InsightQuerySource>,
  sourceId: string | undefined,
  field: InsightFilterField | undefined
) {
  if (sourceId)
    return sources[sourceId]
      ? { id: sourceId, source: sources[sourceId], error: '' }
      : { id: '', source: null, error: '目标分析组件当前未运行，请检查筛选来源' }
  const entries = Object.entries(sources)
  if (!entries.length) return { id: '', source: null, error: '' }
  const mapped = field ? entries.filter(([, source]) => !!source.fields[field]) : []
  const choices = mapped.length ? mapped : entries
  const signatures = new Set(
    choices.map(([, source]) =>
      JSON.stringify([source.identity, field && source.fields[field], field === 'entity' && source.fields.label])
    )
  )
  if (signatures.size !== 1)
    return { id: '', source: null, error: '存在多个分析来源或字段映射，请在页面筛选配置中选择目标组件' }
  const [id, source] = choices.sort(([a], [b]) => a.localeCompare(b))[0]
  return { id, source, error: '' }
}
