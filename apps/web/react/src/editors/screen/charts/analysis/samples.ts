import type { AnalysisKind, AnalysisRow } from './types'

export function analysisSample(kind: AnalysisKind): { source: AnalysisRow[]; links?: AnalysisRow[] } {
  if (kind === 'Pareto') return { source: [61, 23, 10, 6, 0].map((value, record) => ({ record, entity: `sample-cause-${record}`, category: ['尺寸', '表面', '装配', '其它', '零值类别'][record], value })) }
  if (kind === 'Graph') return { source: [{entity:0,name:'零号节点'},{entity:'0',name:'文本零节点',parent:0},{entity:'device',name:'设备节点',parent:'0'},{entity:'isolated',name:'独立节点'}], links:[{record:0,source:0,target:'device',relation:'来源关联'}] }
  const base: AnalysisRow[] = Array.from({ length: 24 }, (_, index) => ({
    record: index, entity: `sample-device-${index % 6 + 1}`, name: `${index % 6 + 1} 号设备`, category: ['一号产线', '二号产线', '三号产线'][index % 3],
    column: index < 12 ? '白班' : '夜班', value: [32, 45, 39, 55, 48, 62, 41, 37][index % 8],
    target: 50, cost: [32, 45, 39, 55, 48, 62, 41, 37][index % 8] * 0.8, output: 10, lower: 30, upper: 60, temperature: 45 + index % 9, pressure: 10 + index % 5,
    time: `2026-10-${String(index + 1).padStart(2, '0')}T08:00:00+08:00`
  }))
  if (kind === 'BulletChart') return { source: base.slice(0, 3) }
  if (kind === 'GanttChart') return { source: Array.from({ length: 6 }, (_, index) => {
    const start = Date.parse('2026-10-22T08:00:00+08:00') + index * 7200000, end = start + 14400000
    return { record: `sample-task-${index}`, task: `sample-task-${index}`, entity: `sample-device-${index % 3}`, name: `示例任务 ${index + 1}`, category: `${index % 3 + 1} 号设备`, status: ['计划', '进行中', '完成'][index % 3], progress: [0, 50, 100][index % 3],
      start: new Date(start).toISOString(), end: new Date(end).toISOString(), actualStart: index % 3 ? new Date(start + 900000).toISOString() : null, actualEnd: index % 3 === 2 ? new Date(end + 1800000).toISOString() : null,
      resources: [{ id: index % 2, name: `示例班组 ${index % 2 + 1}` }, { id: 'sample-tool', name: '共用工装' }], dependsOn: index ? [{ task: `sample-task-${index - 1}`, type: 'SS', lagMinutes: 120 }] : [] }
  }) }
  if (kind === 'StateTimeline') return { source: Array.from({ length: 12 }, (_, index) => ({
    entity: `sample-device-${Math.floor(index / 4) + 1}`, category: `${Math.floor(index / 4) + 1} 号设备`,
    status: ['运行', '运行', '检修', '运行'][index % 4],
    start: `2026-10-22T${String(8 + index % 4 * 2).padStart(2, '0')}:00:00+08:00`,
    end: `2026-10-22T${String(10 + index % 4 * 2).padStart(2, '0')}:00:00+08:00`
  })) }
  if (kind === 'CohortMatrix') return { source: Array.from({ length: 16 }, (_, index) => ({
    record: `sample-cohort-window-${index}`, entity: `sample-cohort-${Math.floor(index / 4)}`, windowState: index % 4 + Math.floor(index / 4) > 3 ? 'pending' : 'observed',
    cohort: `2026-${String(7 + Math.floor(index / 4)).padStart(2, '0')}`, period: index % 4,
    value: index % 4 + Math.floor(index / 4) > 3 ? null : 100 - index % 4 * 12,
    denominator: 100
  })) }
  return { source: base }
}
