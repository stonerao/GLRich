import {
  biFilterSchema,
  biChartKindSchema,
  resolveBIChartKind,
  mergeBIStatistics,
  measureBIStatistics,
  type BIFilter,
  type BIQueryRequest,
  type BIQueryResult,
  type BIStatistics,
  type BIColumn
} from '@w3d/contracts/schemas'
import type { AnalysisOption, AnalysisRow, AnalysisStatistics } from '../types'
import type { InsightFilter } from '../filters/model'
import type { InsightFilterField, InsightFilterFields } from '../filters/model'
import type { InsightTimeMessage } from '../scope'
import { insightThemes } from '../themes'
import { recordCell, type RecordColumn } from '../records/model'

export const analysisQueryKinds = new Set<string>(biChartKindSchema.options)

export function analysisQueryComponentKind(key: string, option: object) {
  return resolveBIChartKind(key, 'analysisMode' in option ? option.analysisMode : undefined) ?? null
}

export interface BIQueryConfig {
  enabled: boolean
  accessCode: string
  accessId?: string
  params: BIQueryRequest['params']
  recordFields: string[]
  publicParams?: string[]
  parameterBindings?: Record<string, unknown>
}
export function querySourceAvailability(source: { status: number; mode: string; sourceType?: string }) {
  if (source.status !== 1) return { disabled: true, label: '已停用' }
  if (source.sourceType === 'http' || source.mode === 'pipeline') return { disabled: true, label: '暂不支持完整分析' }
  if (source.mode === 'sql') return source.sourceType === 'file'
    ? { disabled: true, label: '文件表不支持 SQL 模式' } : { disabled: false, label: 'SQL 结果' }
  return { disabled: source.mode !== 'table', label: source.mode === 'table' ? '表结果' : '暂不支持完整分析' }
}
export interface BIQueryOption {
  heading: string
  themePreset: AnalysisOption['themePreset']
  density: AnalysisOption['density']
  dataMode: AnalysisOption['dataMode']
  dataset: unknown
  updatedAt: string
  staleAfterSeconds: number
  biQuery?: BIQueryConfig
  fields: Pick<AnalysisOption['fields'], 'entity' | 'time'> & Partial<AnalysisOption['fields']>
  filterFields?: InsightFilterFields
  rowKey?: string
  selectionMode?: AnalysisOption['selectionMode']
  interactionScope: string
  filterScope?: string
  timeScope?: string
  timeFilter?: AnalysisOption['timeFilter']
  timeZone: string
  pageSize: number
  recordColumns?: RecordColumn[]
  labels?: Record<string, string>
  dimensions?: string[]
  aggregate?: AnalysisOption['aggregate']
  binCount?: number
  calendarYear?: string
  intervalRows?: boolean
  paretoThreshold?: string
}
export type QuerySettingsOption = Pick<BIQueryOption, 'biQuery' | 'fields' | 'filterFields' | 'rowKey' | 'recordColumns' | 'dimensions' | 'aggregate' | 'labels' | 'dataset' | 'updatedAt' | 'dataMode' | 'timeZone'> & {
  filterField?: InsightFilterField
  selectValue?: unknown
  filterValueSelected?: boolean
  multiple?: boolean
  showAll?: boolean
}
export function queryRecordFields(option: Pick<BIQueryOption, 'recordColumns' | 'biQuery'>, recordsOnly = false) {
  return recordsOnly ? (option.recordColumns || []).filter(column => column.visible !== false && column.field).map(column => column.field) : option.biQuery?.recordFields || []
}
export function queryRecordCell(value: unknown, type: BIColumn['type'], timeZone: string, timeField = false) {
  return recordCell(value, type === 'timestamp' || timeField && !['date','datetime'].includes(type), timeZone)
}
export interface BIQuerySelection {
  identity: string
  filters: BIFilter[]
  label: string
  ownerId?: string
}
export type BIAggregateResult = Extract<BIQueryResult, { kind: 'aggregate' }>
export type BIHistogramResult = Extract<BIQueryResult, { kind: 'histogram' }>
export type BIBoxPlotResult = Extract<BIQueryResult, { kind: 'boxplot' }>
export type BIRecordsResult = Extract<BIQueryResult, { kind: 'records' }>
export type BIValuesResult = Extract<BIQueryResult, { kind: 'values' }>
export interface InsightQuerySource {
  identity: string
  title: string
  mode: string
  fields: InsightFilterFields
  status: 'pending' | 'loading' | 'error' | 'ok' | 'empty'
  message: string
  asOf: string
  total: BIStatistics | BIHistogramResult['total'] | { rows: number; valid: number | null } | null
  metric: string | null
  refresh: number
  valuesRequest: (
    field: InsightFilterField,
    input: { search: string; page: number; pageSize: number; excludeId: string }
  ) => Extract<BIQueryRequest, { kind: 'values' }>
}

export function queryIdentity(option: Pick<BIQueryOption, 'biQuery' | 'timeZone'>) {
  const query = option.biQuery
  return JSON.stringify([
    query?.accessCode,
    Object.entries(query?.params || {}).sort(([a], [b]) => a.localeCompare(b)),
    option.timeZone,
    ...(query?.accessId ? [query.accessId] : [])
  ])
}

export function histogramBinLabels(result: BIHistogramResult) {
  const boundaries = [...new Set(result.bins.flatMap(bin => [bin.lower, bin.upper]))]
  let precision = 4
  const format = (value: number) => Number(value.toPrecision(precision)).toString()
  while (precision < 17 && new Set(boundaries.map(format)).size < boundaries.length) precision++
  const label = (value: number) => `${Number(format(value)) === value ? '' : '≈'}${format(value)}`
  return result.bins.map((bin, index) => `[${label(bin.lower)}, ${label(bin.upper)}${index === result.bins.length - 1 ? ']' : ')'}`)
}

export function histogramQueryChart(result: BIHistogramResult, unit: string, theme: AnalysisOption['themePreset'] = 'bi-light') {
  const palette = insightThemes[theme] || insightThemes['bi-light']
  const labels = histogramBinLabels(result)
  const axis = { axisLabel: { color: palette.muted }, axisLine: { lineStyle: { color: palette.border } }, nameTextStyle: { color: palette.muted } }
  return {
    animation: false, color: palette.colors, backgroundColor: 'transparent', textStyle: { color: palette.text },
    tooltip: { trigger: 'axis', renderMode: 'richText', confine: true, backgroundColor: palette.surface, borderColor: palette.border, textStyle: { color: palette.text } },
    grid: { left: 48, right: 18, top: 28, bottom: 60, containLabel: true },
    xAxis: { ...axis, type: 'category', name: unit, nameLocation: 'middle', nameGap: 40, data: labels },
    yAxis: { ...axis, type: 'value', name: '样本数', minInterval: 1, splitLine: { lineStyle: { color: palette.border } } },
    series: [{ type: 'bar', barCategoryGap: '2%', data: result.bins.map((bin, index) => ({ value: bin.count, name: labels[index], queryFilter: bin.filter })) }]
  }
}

export function queryScopeFilters(
  option: Pick<BIQueryOption, 'filterFields' | 'fields' | 'rowKey' | 'intervalRows' | 'timeFilter'>,
  filters: Record<string, InsightFilter> | undefined,
  time: InsightTimeMessage | null | undefined
): BIFilter[] {
  const result: BIFilter[] = []
  for (const filter of Object.values(filters || {})) {
    if ('range' in filter && option.intervalRows) {
      const field = option.filterFields?.start || option.fields.start, endField = option.filterFields?.end || option.fields.end
      if (!field || !endField) throw new Error('区间查询尚未映射开始／结束时间字段')
      result.push({ field, operator: 'overlap', endField, values: filter.range })
      continue
    }
    const field =
      filter.field === 'record' ? option.rowKey || option.filterFields?.record : option.filterFields?.[filter.field]
    if (!field) throw new Error(`查询筛选字段 ${filter.field} 尚未映射`)
    result.push(
      biFilterSchema.parse(
        'range' in filter
          ? { field, operator: 'range', values: filter.range }
          : { field, operator: 'values', values: filter.values }
      )
    )
  }
  if (time && !time.sample && time.mode === 'history' && option.timeFilter && option.timeFilter !== 'none') {
    if (option.intervalRows) {
      const field = option.fields.start, endField = option.fields.end
      if (!field || !endField) throw new Error('区间查询尚未映射开始／结束时间字段')
      const cursor = option.timeFilter === 'cursor' ? time.cursor : null
      if (cursor !== null && time.range && (cursor < time.range[0] || cursor > time.range[1])) result.push({ field, operator: 'values', values: [] })
      else if (cursor !== null || time.range) result.push({ field, operator: 'overlap', endField, values: cursor !== null ? [cursor, cursor] : time.range! })
      return result
    }
    const field = option.fields.time
    if (!field) throw new Error('时间联动尚未映射查询时间字段')
    const end =
      option.timeFilter === 'cursor' && time.cursor !== null
        ? Math.min(time.range?.[1] ?? Infinity, time.cursor)
        : time.range?.[1]
    if (time.range && end !== undefined) result.push({ field, operator: 'range', values: [time.range[0], end] })
    else if (end !== undefined) result.push({ field, operator: 'before', value: end })
  }
  return result
}

/** 分组仅作为视图桶；统计因子留在 WeakMap，绝不写入原始 dataset 或生成记录 ID。 */
export function queryBuckets(result: BIAggregateResult): { rows: AnalysisRow[]; statistics: AnalysisStatistics } {
  const factors = new WeakMap<AnalysisRow, BIStatistics>()
  const rows = result.groups.map(group => {
    const row = Object.fromEntries(result.dimensions.map((field, index) => [field, group.values[index]]))
    factors.set(row, group.statistics)
    return row
  })
  const combined = (items: AnalysisRow[]) =>
    mergeBIStatistics(
      items.map(row => {
        const value = factors.get(row)
        if (!value) throw new Error('聚合视图不能混入原始记录')
        return value
      })
    )
  return {
    rows,
    statistics: {
      measure: items => measureBIStatistics(combined(items), result.aggregate),
      count: items => combined(items).rows,
      minimum: items => combined(items).min,
      complete: items => {
        const value = combined(items)
        return value.rows === value.valid
      }
    }
  }
}
