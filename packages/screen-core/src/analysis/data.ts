import type { AnalysisAggregate, AnalysisRow } from './types.js'

export function rowsOf(dataset: unknown): AnalysisRow[] {
  const source = Array.isArray(dataset) ? dataset : (dataset as { source?: unknown } | null)?.source
  return Array.isArray(source) ? source.filter((row): row is AnalysisRow => !!row && typeof row === 'object' && !Array.isArray(row)) : []
}

export function numeric(value: unknown): number | null {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean') return null
  const result = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
  return Number.isFinite(result) ? result : null
}

export function aggregate(rows: AnalysisRow[], field: string, operation: AnalysisAggregate): number | null {
  if (operation === 'count') return rows.length
  let count = 0, sum = 0, minimum = Infinity, maximum = -Infinity
  for (const row of rows) {
    const value = numeric(row[field])
    if (value === null) continue
    count++; sum += value; minimum = Math.min(minimum, value); maximum = Math.max(maximum, value)
  }
  if (!count) return null
  if (operation === 'min') return minimum
  if (operation === 'max') return maximum
  return operation === 'average' ? sum / count : sum
}

export function completeAggregate(rows: AnalysisRow[], field: string, operation: AnalysisAggregate) {
  return operation !== 'count' && rows.some(row => numeric(row[field]) === null) ? null : aggregate(rows, field, operation)
}

export function labelOf(value: unknown): string {
  return value === null || value === undefined || value === '' ? '未分类' : String(value)
}

export function groupRows(rows: AnalysisRow[], fields: string[]): Map<string, { labels: string[]; rows: AnalysisRow[] }> {
  const groups = new Map<string, { labels: string[]; rows: AnalysisRow[] }>()
  for (const row of rows) {
    const values = fields.map(field => row[field] ?? null)
    const key = JSON.stringify(values)
    const group = groups.get(key) || { labels: values.map(labelOf), rows: [] }
    group.rows.push(row)
    groups.set(key, group)
  }
  return groups
}

export function dimensionAxis(rows: AnalysisRow[], field: string) {
  const groups = [...groupRows(rows, [field])], counts = new Map<string, number>()
  for (const [, group] of groups) counts.set(group.labels[0], (counts.get(group.labels[0]) || 0) + 1)
  return groups.map(([key, group]) => {
    const value = group.rows[0][field] ?? null, label = labelOf(value)
    const type = value === null ? '缺失' : typeof value === 'number' ? '数值' : typeof value === 'string' ? '文本' : typeof value === 'boolean' ? '布尔' : '对象'
    return { key, value, rows: group.rows, label: counts.get(label)! > 1 ? `${label}（${type}）` : label }
  })
}

export function quantile(sorted: number[], fraction: number): number | null {
  if (!sorted.length) return null
  const position = (sorted.length - 1) * fraction
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const start = sorted[lower], end = sorted[upper], weight = position - lower, difference = end - start
  return Number.isFinite(difference) ? start + difference * weight : start * (1 - weight) + end * weight
}

export function timestamp(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && Number.isFinite(new Date(value).getTime()) ? value : null
  if (typeof value !== 'string' || !value.trim()) return null
  // 日期按 UTC 零点；带时间的字符串必须有时区，避免同一页面在两台机器上错位。
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) && !/(Z|[+-]\d{2}:\d{2})$/.test(value)) return null
  const date = /^\d{4}-\d{2}-\d{2}(?=$|[Tt ])/.exec(value)?.[0]
  if (date) {
    const day = Date.parse(date + 'T00:00:00Z')
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return null
  }
  const result = Date.parse(value)
  return Number.isFinite(result) ? result : null
}

export function formatNumber(value: unknown): string {
  const number = numeric(value)
  return number === null ? '—' : new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 }).format(number)
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>()

export function dayInZone(value: unknown, timeZone: string): string | null {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return timestamp(value) === null ? null : value
  }
  const time = timestamp(value)
  if (time === null) return null
  let formatter = dayFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayFormatters.set(timeZone, formatter)
  }
  const parts = formatter.formatToParts(time)
  const pick = (type: string) => parts.find(part => part.type === type)?.value
  return `${pick('year')}-${pick('month')}-${pick('day')}`
}
