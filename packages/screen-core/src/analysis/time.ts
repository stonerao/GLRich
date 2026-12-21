import { timestamp } from './data.js'
import type { AnalysisRow } from './types.js'
import type { InsightTimeMessage } from './types.js'

// 观测区间结束表示数据覆盖，计划结束日期不能当作数据新鲜度。
export function analysisDataTimeField(kind:string,fields:{time:string;end:string},filterFields?:{time?:string}) {
  return kind==='StateTimeline'?fields.end:kind==='GanttChart'?filterFields?.time:fields.time
}

export function filterTimeRows(rows: AnalysisRow[], fields: { time: string; start: string; end: string }, message: InsightTimeMessage | null | undefined, filter: string | undefined, intervals = false) {
  if (!message || message.mode === 'live' || !filter || filter === 'none') return { rows, error: '' }
  const cursor = filter === 'cursor' ? message.cursor : null
  if (!message.range && cursor === null) return { rows, error: '' }
  const from = message.range?.[0] ?? -Infinity
  const to = Math.min(message.range?.[1] ?? Infinity, cursor ?? Infinity)
  const selected: AnalysisRow[] = []
  for (const row of rows) {
    const start = timestamp(row[intervals ? fields.start : fields.time])
    const end = intervals ? timestamp(row[fields.end]) : start
    if (start === null || end === null || end < start) return { rows: [], error: '时间联动需要有效的时间字段；时间戳使用毫秒，日期时间须含时区' }
    // 点数据包含范围两端；状态区间采用 [start,end)，交界时刻只属于后一状态。
    const matches = intervals
      ? cursor !== null ? start <= cursor && end > cursor && cursor >= from && cursor <= to : start <= to && end > from
      : start >= from && start <= to
    if (matches) selected.push(row)
  }
  return { rows: selected, error: '' }
}
