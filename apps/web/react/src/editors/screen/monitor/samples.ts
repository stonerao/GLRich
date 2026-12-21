import type { AnalysisRow, DataRecord } from '@w3d/screen-core'
import type { MonitorKind } from './types'

export const monitorFields = { entity: 'entity', parent: 'parent', name: 'name', status: 'status', time: 'time', eventId: 'eventId', message: 'message' }

export function mapMonitorSample(dataset: { source: AnalysisRow[] }, fields: DataRecord, filterFields: DataRecord = {}) {
  const filterNames: Record<string, string> = { entity: 'entity', label: 'name', category: 'category', status: 'status', time: 'time', record: 'eventId', start: 'start', end: 'end' }
  const mappings: [string, unknown][] = [...Object.entries(fields), ...Object.entries(filterFields).map(([field, target]): [string, unknown] => [filterNames[field] || field, target])]
  return { ...dataset, source: dataset.source.map(row => {
    const next = { ...row }
    for (const [field, target] of mappings) if (typeof target === 'string' && target && Object.hasOwn(row, field)) next[target] = row[field]
    return next
  }) }
}

export function monitorSample(kind: MonitorKind): { source: AnalysisRow[] } {
  const states = ['running', 'running', 'idle', 'maintenance', 'alarm', null, 'offline', 'running']
  const devices = Array.from({ length: 24 }, (_, index) => ({
    entity: `sample-device-${index + 1}`, parent: `sample-line-${Math.floor(index / 8) + 1}`,
    name: `${['一', '二', '三'][Math.floor(index / 8)]}线设备 ${String(index % 8 + 1).padStart(2, '0')}`,
    status: states[index % states.length], time: '2026-10-22T08:00:00+08:00'
  }))
  if (kind === 'EntityTree') return { source: [
    { entity: 'sample-park', parent: null, name: '示例园区', status: null },
    ...['一', '二', '三'].map((name, index) => ({ entity: `sample-line-${index + 1}`, parent: 'sample-park', name: `${name}号产线`, status: null })),
    ...devices
  ] }
  if (kind === 'StatusMatrix') return { source: devices }
  return { source: devices.slice(0, 12).map((row, index) => ({
    ...row, eventId: `sample-event-${index + 1}`, time: new Date(Date.UTC(2026, 9, 22, 0, 30 - index)).toISOString(),
    status: index % 4 === 0 ? 'alarm' : index % 3 === 0 ? 'maintenance' : 'running',
    message: index % 4 === 0 ? '温度阈值告警，等待查看' : index % 3 === 0 ? '检修任务开始' : '设备状态更新'
  })) }
}
