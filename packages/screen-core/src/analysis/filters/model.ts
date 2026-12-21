import type { AnalysisRow } from '../types.js'
import { timestamp } from '../data.js'
import { recordIdentities } from '../selection.js'

export type InsightFilterField = 'entity' | 'category' | 'status' | 'time' | 'record'
export interface InsightTimeFilter { field: 'time'; range: [number, number]; timeZone?: string; comparison?: { kind: 'previousPeriod' | 'previousYear'; range: [number, number] } }
export type InsightFilter = { field: InsightFilterField; values: unknown[] } | InsightTimeFilter
export type InsightFilterFields = Partial<Record<InsightFilterField | 'start' | 'end' | 'label', string>>
export interface InsightFilterSource {
  rows: AnalysisRow[]; fields: InsightFilterFields
  diagnostics?: { title: string; mode: string; status: string; message: string; updatedAt: string; live: boolean; requiredFields: string[]; timeField?:string }
}

/** 各筛选条件取交集；实体 0 与字符串 "0" 保持不同，缺失字段不能静默忽略。 */
export function filterInsightRows(rows: AnalysisRow[], fields: InsightFilterFields | undefined, filters: Record<string, InsightFilter> | undefined, intervals = false) {
  let result = rows
  for (const filter of Object.values(filters || {})) {
    if ('range' in filter) {
      const startField = intervals ? fields?.start : fields?.time
      const endField = intervals ? fields?.end : startField
      if (!startField || !endField) return { rows: [], error: '时间筛选尚未映射可信时间字段' }
      const next: AnalysisRow[] = []
      for (const row of result) {
        const start = timestamp(row[startField])
        const end = timestamp(row[endField])
        if (start === null || end === null || end < start) return { rows: [], error: '时间筛选需要有效时间；日期时间必须包含时区' }
        const matches = intervals ? start <= filter.range[1] && end > filter.range[0] : start >= filter.range[0] && start <= filter.range[1]
        if (matches) next.push(intervals && filter.range[1] > filter.range[0]
          ? { ...row, [startField]: Math.max(start, filter.range[0]), [endField]: Math.min(end, filter.range[1]) }
          : row)
      }
      result = next
    } else {
      const field = fields?.[filter.field]
      if (!field) return { rows: [], error: `筛选字段 ${filter.field} 尚未映射` }
      if (filter.field === 'record') {
        const identities = recordIdentities(result, field)
        if (identities.error) return { rows: [], error: identities.error }
      }
      const values = new Set(filter.values)
      if (result.some(row => !Object.hasOwn(row, field))) return { rows: [], error: `数据缺少筛选字段 ${field}` }
      result = result.filter(row => values.has(row[field]))
    }
  }
  return { rows: result, error: '' }
}
