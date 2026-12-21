import { aggregate, timestamp, numeric } from '../data'
import type { AnalysisRow } from '../types'
import type { InsightFilterFields } from './model'

export interface MetricContract {
  ref?: string
  denominatorField?: string
  referenceField?: string
  sourceUnitField?: string
  scale?: number
}

/** 存量快照按实体取最后一次观测；同刻冲突不依赖数组顺序。 */
function latestRows(rows: AnalysisRow[], fields: InsightFilterFields, compared: string[]) {
  if (!fields.entity) return { rows: [], error: '快照指标需要明确的实体映射' }
  const latest = new Map<unknown, { row: AnalysisRow; at: number | null }>()
  for (const row of rows) {
    const id = row[fields.entity]
    if (id === null || id === undefined || id === '') return { rows: [], error: '快照数据缺少实体引用' }
    const at = fields.time ? timestamp(row[fields.time]) : null
    const previous = latest.get(id)
    if (previous && (at === null || previous.at === null || (at === previous.at && compared.some(key => !Object.is(row[key], previous.row[key]))))) return { rows: [], error: '同一实体有多个快照，需要明确的时间与优先级' }
    if (!previous || (at !== null && previous.at !== null && at > previous.at)) latest.set(id, { row, at })
  }
  return { rows: [...latest.values()].map(item => item.row), error: '' }
}

export function calculateFilterMetric(rows: AnalysisRow[], mode: string, field: string, fields: InsightFilterFields = {}, running: string[] = [], known: string[] = [], contract: MetricContract = {}) {
  if (mode === 'distinct' && rows.some(row => !Object.hasOwn(row, field))) return { value: '--', error: `数据缺少指标字段 ${field}` }
  if (mode === 'distinct') return { value: String(new Set(rows.map(row => row[field]).filter(value => value !== null && value !== undefined && value !== '')).size), error: '' }
  const divisor = mode === 'capacityRatio' || mode === 'ratio' ? contract.denominatorField : mode === 'difference' ? contract.referenceField : ''
  if (['ratio', 'capacityRatio', 'difference'].includes(mode) && !divisor) return { value: '--', error: '请明确分母或比较基准字段' }
  if (['onlineRate', 'latestSum', 'capacityRatio'].includes(mode)) {
    if (mode === 'onlineRate' && !fields.status) return { value: '--', error: '在线率需要明确的实体与状态映射' }
    const latest = latestRows(rows, fields, [mode === 'onlineRate' ? fields.status! : field, divisor || '', contract.sourceUnitField || ''].filter(Boolean))
    if (latest.error) return { value: '--', error: latest.error }
    rows = latest.rows
  }
  if (mode === 'onlineRate') {
    const statuses = rows.map(item => item[fields.status!])
    if (statuses.some(status => !known.includes(String(status)))) return { value: '--', error: '存在未知状态，不能推算在线率' }
    const online = statuses.filter(status => running.includes(String(status))).length
    return { value: statuses.length ? String(Math.round(online / statuses.length * 10000) / 100) : '--', error: '' }
  }
  if (contract.sourceUnitField) {
    const units = rows.map(row => row[contract.sourceUnitField!])
    if (units.some(unit => typeof unit !== 'string' || !unit.trim()) || new Set(units).size > 1) return { value: '--', error: '来源单位缺失或不一致，不能合并计算' }
  }
  for (const key of [field, divisor].filter((key): key is string => !!key)) {
    if (rows.some(row => !Object.hasOwn(row, key))) return { value: '--', error: `数据缺少指标字段 ${key}` }
    if (rows.some(row => numeric(row[key]) === null)) return { value: '--', error: '指标存在缺测，不能用部分合计替代完整口径' }
  }
  const value = aggregate(rows, field, 'sum')
  if (divisor) {
    const reference = aggregate(rows, divisor, 'sum')
    if (value === null || reference === null) return { value: '--', error: '' }
    if (mode === 'difference') return { value: String(value - reference), error: '' }
    if (mode === 'capacityRatio' && rows.some(row => numeric(row[field])! < 0 || numeric(row[divisor])! < 0)) return { value: '--', error: '容量和占用不能为负数' }
    if (reference === 0) return { value: '--', error: '分母为 0，无法计算比率' }
    const ratio = value / reference * (mode === 'capacityRatio' ? 100 : contract.scale ?? 1)
    return { value: String(ratio), error: mode === 'capacityRatio' && rows.some(row => numeric(row[field])! > numeric(row[divisor])!) ? '存在超容量占用，请核对来源' : '' }
  }
  return { value: value === null ? '--' : String(value), error: '' }
}
