import type { AnalysisRow } from '@w3d/screen-core'
import { analysisTimestamp as timestamp } from '@w3d/screen-core'
import { entityKey } from './data'

export function entityChoices(rows: AnalysisRow[], entityField: string, labelField: string) {
  const choices = new Map<string, { key: string; value: unknown; label: string }>()
  for (const row of rows) {
    const value = row[entityField]
    const key = entityKey(value)
    if (key !== null && !choices.has(key)) choices.set(key, { key, value, label: String(row[labelField] ?? value) })
  }
  return [...choices.values()]
}

/** 实体属性取当前结果中的最新记录；相同时刻的冲突不能按数组顺序猜测。 */
export function currentEntityRecord(rows: AnalysisRow[], entityField: string, timeField: string, values: unknown[], noun = '实体') {
  if (values.length !== 1) return { row: null, error: values.length ? `请选择一个${noun}查看详情` : `请先选择${noun}` }
  const matches = rows.filter(row => Object.is(row[entityField], values[0]))
  if (!matches.length) return { row: null, error: `当前条件下没有所选${noun}的记录` }
  if (matches.length === 1) return { row: matches[0], error: '' }
  const times = matches.map(row => timestamp(row[timeField]))
  if (times.some(time => time === null)) return { row: null, error: '多条实体记录需要有效的时间字段' }
  let latest = -Infinity
  for (const time of times) if (time !== null && time > latest) latest = time
  const candidates = matches.filter((_, index) => times[index] === latest)
  if (candidates.some(row => JSON.stringify(row) !== JSON.stringify(candidates[0]))) return { row: null, error: '同一实体的最新时刻存在冲突记录，请明确来源' }
  return { row: candidates[0], error: '' }
}

export function resourceHref(value: unknown, base: string) {
  if (typeof value !== 'string' || !value.trim()) return null
  try { const url = new URL(value, base); return ['http:', 'https:'].includes(url.protocol) ? url.href : null }
  catch { return null }
}
