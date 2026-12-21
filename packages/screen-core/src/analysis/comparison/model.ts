import { aggregate, numeric, timestamp } from '../data.js'
import type { AnalysisAggregate, AnalysisRow } from '../types.js'

export interface ComparisonFields { value: string; target: string; year: string; previous: string; time: string }

// 基期缺测时不能对剩余行求和，否则比较双方的样本集合不同。
function completeAggregate(rows: AnalysisRow[], field: string, operation: AnalysisAggregate) {
  return !field || !rows.length || rows.some(row => numeric(row[field]) === null) ? null : aggregate(rows, field, operation)
}

export function comparisonChange(current: number | null, baseline: number | null) {
  const absolute = current === null || baseline === null ? null : current - baseline
  return { absolute, percent: absolute === null || baseline === 0 ? null : absolute / Math.abs(baseline!) * 100 }
}

export function comparisonSummary(rows: AnalysisRow[], fields: ComparisonFields, operation: AnalysisAggregate) {
  const current = completeAggregate(rows, fields.value, operation)
  const target = completeAggregate(rows, fields.target, operation)
  const year = completeAggregate(rows, fields.year, operation)
  const previous = completeAggregate(rows, fields.previous, operation)
  return { current, target, year, previous,
    achievement: current === null || target === null || target === 0 ? null : current / target * 100,
    yearChange: comparisonChange(current, year), previousChange: comparisonChange(current, previous) }
}

export function comparisonTrend(rows: AnalysisRow[], fields: ComparisonFields, operation: AnalysisAggregate) {
  const groups = new Map<number, AnalysisRow[]>()
  for (const row of rows) {
    const time = timestamp(row[fields.time])
    if (time === null) throw new Error('比较趋势需要有效时间；时间字符串须带时区')
    const group = groups.get(time) || []
    group.push(row)
    groups.set(time, group)
  }
  return [...groups].sort(([left], [right]) => left - right).map(([time, sourceRows]) => ({
    time, sourceRows, ...comparisonSummary(sourceRows, fields, operation),
  }))
}
