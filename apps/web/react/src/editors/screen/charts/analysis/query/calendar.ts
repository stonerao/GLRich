import { measureBIStatistics, type BIQueryResult } from '@w3d/contracts/schemas'
import type { AnalysisOption } from '../types'
import { buildAnalysisChart } from '../charts/build'
import { queryBuckets } from './model'

export type BICalendarResult = Extract<BIQueryResult, { kind: 'calendar' }>

export function calendarDayOptions(result: BICalendarResult) {
  return result.days.map(day => {
    const value = measureBIStatistics(day.statistics, result.aggregate)
    return { date: day.date, filter: day.filter, label: `${day.date} · ${day.statistics.rows} 条 · ${value === null ? '观测不完整' : value}` }
  })
}

export function calendarQueryChart(result: BICalendarResult, option: AnalysisOption) {
  const buckets = queryBuckets({
    schemaVersion: result.schemaVersion, kind: 'aggregate', accessCode: result.accessCode,
    asOf: result.asOf, aggregate: result.aggregate, metric: result.metric,
    dimensions: [result.timeField], total: result.total,
    groups: result.days.map(day => ({ values: [day.date], statistics: day.statistics }))
  })
  return buildAnalysisChart('CalendarHeatmap', buckets.rows, {
    ...option, calendarYear: String(result.year).padStart(4, '0'),
    fields: { ...option.fields, time: result.timeField }
  }, [], buckets.rows, buckets.statistics)
}
