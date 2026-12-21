import { numeric, timestamp } from '../data'
import type { AnalysisRow } from '../types'
export interface RecordColumn { field: string; title: string; unit?: string; visible?: boolean }

export function orderRecords(rows: AnalysisRow[], field: string, descending: boolean, timeField = '') {
  if (!field) return rows
  return rows.map((row, index) => ({ row, index })).sort((left, right) => {
    const a = field === timeField ? timestamp(left.row[field]) : left.row[field], b = field === timeField ? timestamp(right.row[field]) : right.row[field]
    if (a == null || b == null) return a == null && b == null ? left.index - right.index : a == null ? 1 : -1
    const na = numeric(a), nb = numeric(b)
    const difference = na !== null && nb !== null ? na - nb : String(a).localeCompare(String(b), 'zh-CN')
    return difference ? difference * (descending ? -1 : 1) : left.index - right.index
  }).map(item => item.row)
}

export function recordCell(value: unknown, time = false, timeZone = 'Asia/Shanghai') {
  if (value == null) return '—'
  if (time) {
    const instant = timestamp(value)
    if (instant === null) return `${String(value)}（时间无效）`
    return new Intl.DateTimeFormat('zh-CN', { timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', timeZoneName:'short', hour12:false }).format(instant)
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

export function searchRecords(rows: AnalysisRow[], fields: string[], query: string) {
  const value = query.trim().toLocaleLowerCase()
  return value ? rows.filter(row => fields.some(field => String(row[field] ?? '').toLocaleLowerCase().includes(value))) : rows
}
