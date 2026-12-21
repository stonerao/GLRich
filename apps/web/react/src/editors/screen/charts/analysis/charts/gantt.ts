import { graphic } from 'echarts/core'
import { formatNumber, numeric, timestamp } from '../data'
import { recordIdentities } from '../selection'
import type { AnalysisOption, AnalysisRow, Palette } from '../types'
import type { EChartsOption } from 'echarts'

type Reference = string | number
type DependencyType = 'FS' | 'SS' | 'FF' | 'SF'
interface Resource { id: Reference; name?: string; label: string }
export interface GanttTask {
  id: Reference; key: string; label: string; row: AnalysisRow; start: number; end: number
  actualStart: number | null; actualEnd: number | null; progress: number | null; status: string
  resources: Resource[]; resourceState: 'unknown' | 'unassigned' | 'assigned'
}
export interface GanttDependency { from: GanttTask; to: GanttTask; type: DependencyType; lagMinutes: number; violated: boolean }
interface Lane { key: string; label: string; tasks: GanttTask[]; peak: number | null }
const keyOf = (value: Reference) => JSON.stringify(value)
const present = (value: unknown) => value !== null && value !== undefined && value !== ''
function reference(value: unknown): Reference {
  if ((typeof value !== 'string' && typeof value !== 'number') || value === '' || (typeof value === 'number' && !Number.isFinite(value))) throw new Error('任务／资源引用必须是有效字符串或数值，数字 0 与文本 0 分开')
  return value
}
function optionalTime(value: unknown) {
  const time = timestamp(value)
  if (present(value) && time === null) throw new Error('实际时间无效，日期时间必须包含时区')
  return time
}
function typedLabels(items: Array<{ id: Reference; label: string }>) {
  const counts = new Map<string, number>()
  for (const item of items) counts.set(item.label, (counts.get(item.label) || 0) + 1)
  return items.map(item => counts.get(item.label)! > 1 ? `${item.label} · ${String(item.id)}（${typeof item.id === 'number' ? '数值' : '文本'}）` : item.label)
}

export function ganttModel(rows: AnalysisRow[], option: AnalysisOption, sourceRows = rows) {
  const fields = option.ganttFields!
  if (sourceRows.length > 2000) throw new Error('甘特图最多加载 2000 个任务，请先缩小查询')
  const identities = recordIdentities(sourceRows, fields.task)
  if (identities.error) throw new Error(`任务标识：${identities.error}`)
  const resources = new Map<string, Resource>()
  let allocationCount = 0
  const tasks: GanttTask[] = sourceRows.map(row => {
    const id = reference(row[fields.task]), start = timestamp(row[option.fields.start]), end = timestamp(row[option.fields.end])
    if (start === null || end === null || end < start) throw new Error('计划必须提供有效起止时间，结束不得早于开始；日期时间必须包含时区')
    const rawProgress = fields.progress ? row[fields.progress] : undefined, amount = numeric(rawProgress), maximum = option.ganttProgressUnit === 'ratio' ? 1 : 100
    if (present(rawProgress) && (amount === null || amount < 0 || amount > maximum)) throw new Error(`任务进度必须在 0～${maximum} 之间，缺失进度保持未知`)
    const actualStart = fields.actualStart ? optionalTime(row[fields.actualStart]) : null, actualEnd = fields.actualEnd ? optionalTime(row[fields.actualEnd]) : null
    if (actualStart !== null && actualEnd !== null && actualEnd < actualStart) throw new Error('实际结束不得早于实际开始')
    const rawResources = fields.resources ? row[fields.resources] : undefined
    if (present(rawResources) && !Array.isArray(rawResources)) throw new Error('资源字段应为引用数组，可使用 {id, name}，没有分配用 []，未知用 null')
    allocationCount += Array.isArray(rawResources) ? rawResources.length : 0
    if (allocationCount > 5000) throw new Error('甘特图最多加载 5000 项资源分配，请先缩小查询')
    const assigned = (Array.isArray(rawResources) ? rawResources : []).map(value => {
      const object = value && typeof value === 'object' && !Array.isArray(value) ? value : null, resourceId = reference(object ? object.id : value), key = keyOf(resourceId)
      const name = object?.name == null ? undefined : String(object.name), resource = resources.get(key) || { id: resourceId, label: '' }
      if (resource.name && name && resource.name !== name) throw new Error('同一资源引用存在不同名称，请先统一资源映射')
      if (name) resource.name = name
      resources.set(key, resource)
      return resource
    })
    if (new Set(assigned.map(resource => keyOf(resource.id))).size !== assigned.length) throw new Error('同一任务重复分配了相同资源')
    return { id, key: keyOf(id), label: String(row[fields.label] ?? row[option.fields.category] ?? id), row, start, end, actualStart, actualEnd, progress: amount === null ? null : amount / maximum * 100, status: String(row[option.fields.status] ?? '未知状态'), resources: assigned,
      resourceState: !Array.isArray(rawResources) ? 'unknown' : assigned.length ? 'assigned' : 'unassigned' }
  })
  typedLabels(tasks).forEach((label, index) => { tasks[index].label = label })
  const resourceList = [...resources.values()]
  typedLabels(resourceList.map(resource => ({ id: resource.id, label: resource.name || String(resource.id) }))).forEach((label, index) => { resourceList[index].label = label })
  const byId = new Map(tasks.map(task => [task.key, task])), dependencies: GanttDependency[] = [], edges = new Map(tasks.map(task => [task.key, [] as string[]])), degrees = new Map(tasks.map(task => [task.key, 0]))
  for (const to of tasks) {
    const raw = fields.dependencies ? to.row[fields.dependencies] : undefined
    if (present(raw) && !Array.isArray(raw)) throw new Error('任务依赖应为引用数组或 {task, type, lagMinutes} 数组')
    const unique = new Set<string>()
    for (const value of Array.isArray(raw) ? raw : []) {
      const object = value && typeof value === 'object' && !Array.isArray(value) ? value : null, from = byId.get(keyOf(reference(object ? object.task : value)))
      if (!from) throw new Error('任务依赖引用不存在，请提供完整任务来源；筛选隐藏的任务不会被误判为缺失')
      if (from === to) throw new Error('任务不能依赖自身')
      const type: DependencyType = object?.type === undefined ? 'FS' : object.type, lagMinutes = object?.lagMinutes === undefined ? 0 : numeric(object.lagMinutes)
      if (!['FS', 'SS', 'FF', 'SF'].includes(type) || lagMinutes === null) throw new Error('依赖类型须为 FS／SS／FF／SF，lagMinutes 须为有效分钟数')
      const key = JSON.stringify([from.id, type])
      if (unique.has(key)) throw new Error('同一任务存在重复依赖')
      unique.add(key)
      const fromTime = type[0] === 'F' ? from.end : from.start, toTime = type[1] === 'F' ? to.end : to.start
      if (dependencies.length >= 5000) throw new Error('甘特图最多加载 5000 条依赖，请先缩小查询')
      dependencies.push({ from, to, type, lagMinutes, violated: toTime < fromTime + lagMinutes * 60000 })
      edges.get(from.key)!.push(to.key); degrees.set(to.key, degrees.get(to.key)! + 1)
    }
  }
  // 用拓扑排序检查完整来源，过滤掉前置任务时不把真实依赖改成悬空引用。
  const queue = tasks.filter(task => degrees.get(task.key) === 0).map(task => task.key)
  for (let index = 0; index < queue.length; index++) for (const next of edges.get(queue[index])!) {
    degrees.set(next, degrees.get(next)! - 1)
    if (degrees.get(next) === 0) queue.push(next)
  }
  if (queue.length !== tasks.length) throw new Error('任务依赖存在循环，请先修正来源排程')
  const visibleKeys = new Set(rows.map(row => keyOf(reference(row[fields.task])))), visible = tasks.filter(task => visibleKeys.has(task.key))
  const visibleDependencies = dependencies.filter(link => visibleKeys.has(link.from.key) && visibleKeys.has(link.to.key))
  const hiddenDependencies = dependencies.filter(link => visibleKeys.has(link.to.key) && !visibleKeys.has(link.from.key)).length
  return { tasks: visible, dependencies: visibleDependencies, hiddenDependencies, resources: resourceList }
}

function resourceLanes(tasks: GanttTask[]): Lane[] {
  const groups = new Map<string, { label: string; tasks: GanttTask[]; unknown: boolean }>()
  for (const task of tasks) {
    const assignments = task.resources.length ? task.resources.map(resource => ({ key: JSON.stringify(['resource', resource.id]), label: resource.label, unknown: false })) : [{ key: `internal:${task.resourceState}`, label: task.resourceState === 'unknown' ? '资源未知' : '未分配资源', unknown: true }]
    for (const resource of assignments) {
      const group = groups.get(resource.key) || { label: resource.label, tasks: [], unknown: resource.unknown }
      group.tasks.push(task); groups.set(resource.key, group)
    }
  }
  return [...groups].flatMap(([key, group]) => {
    const tracks: GanttTask[][] = [], ends: number[] = [], events: Array<[number, number]> = []
    for (const task of [...group.tasks].sort((a, b) => Math.min(a.start, a.actualStart ?? a.start) - Math.min(b.start, b.actualStart ?? b.start))) {
      const start = Math.min(task.start, task.actualStart ?? task.start), end = Math.max(task.end, task.actualEnd ?? task.end)
      let track = ends.findIndex(value => value <= start)
      if (track < 0) { track = tracks.length; tracks.push([]) }
      tracks[track].push(task); ends[track] = end
      if (task.end > task.start) events.push([task.start, 1], [task.end, -1])
    }
    let count = 0, peak = 0
    for (const [, delta] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) { count += delta; peak = Math.max(peak, count) }
    return tracks.map((items, index) => ({ key: JSON.stringify([key, index]), label: `${group.label}${tracks.length > 1 ? ` · 并行 ${index + 1}` : ''}`, tasks: items, peak: group.unknown ? null : peak }))
  })
}

export function ganttChart(rows: AnalysisRow[], option: AnalysisOption, palette: Palette, sourceRows = rows) {
  const model = ganttModel(rows, option, sourceRows), resourceView = option.ganttView === 'resources'
  if (resourceView && !option.ganttFields?.resources) throw new Error('资源占用视图需要映射资源字段')
  const lanes: Lane[] = resourceView ? resourceLanes(model.tasks) : model.tasks.map(task => ({ key: task.key, label: task.label, tasks: [task], peak: null }))
  const showActual = option.ganttShowActual !== false, format = (value: number | null) => value === null ? '未知' : new Intl.DateTimeFormat('zh-CN', { timeZone: option.timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(value)
  const statuses = [...new Set(model.tasks.map(task => task.status))], colorOf = (task: GanttTask) => palette.colors[statuses.indexOf(task.status) % palette.colors.length]
  const items = lanes.flatMap((lane, index) => lane.tasks.map(task => ({ value: [index, task.start, task.end], task, lane, name: task.label, caption: task.label, selectionValue: task.id, sourceRows: [task.row] })))
  function body(params: any, api: any, actual = false) {
    const item = items[params.dataIndex], task = item.task, start = actual ? task.actualStart : task.start, end = actual ? task.actualEnd : task.end
    if (start === null && end === null) return null
    const begin = api.coord([start ?? end, api.value(0)]), finish = api.coord([end ?? start, api.value(0)]), height = Math.min(api.size([0, 1])[1] * (showActual ? .3 : .6), 18), y = begin[1] + (showActual ? actual ? height * .6 : -height * .6 : 0)
    const stroke = actual ? palette.accent : colorOf(task), children: any[] = []
    if (start === null || end === null || start === end) {
      const x = begin[0], radius = Math.max(3, height / 2)
      children.push({ type: 'polygon', shape: { points: [[x, y - radius], [x + radius, y], [x, y + radius], [x - radius, y]] }, style: { fill: actual ? palette.surface : stroke, stroke, lineWidth: 2 } })
    } else {
      const shape = graphic.clipRectByRect({ x: begin[0], y: y - height / 2, width: Math.max(1, finish[0] - begin[0]), height }, params.coordSys)
      if (!shape) return null
      children.push({ type: 'rect', shape, style: { fill: actual ? 'transparent' : stroke, opacity: actual ? 1 : .3, stroke, lineWidth: actual ? 2 : 1 } })
      if (!actual && task.progress !== null && task.progress > 0) {
        const progress = graphic.clipRectByRect({ x: begin[0], y: y - height / 2, width: (finish[0] - begin[0]) * task.progress / 100, height }, params.coordSys)
        if (progress) children.push({ type: 'rect', shape: progress, style: { fill: stroke } })
      }
      if (!actual && task.progress !== null && shape.width > 48) children.push({ type: 'text', style: { x: shape.x + 4, y, text: `${formatNumber(task.progress)}%`, fill: palette.text, verticalAlign: 'middle', fontSize: 11 } })
    }
    return { type: 'group', clipPath: { type: 'rect', shape: { x: params.coordSys.x, y: params.coordSys.y, width: params.coordSys.width, height: params.coordSys.height } }, children }
  }
  const links = !resourceView && option.ganttShowDependencies !== false ? model.dependencies : []
  const linkItems = links.map(link => ({ value: [model.tasks.indexOf(link.to), link.type[0] === 'F' ? link.from.end : link.from.start, link.type[1] === 'F' ? link.to.end : link.to.start, model.tasks.indexOf(link.from)], link, sourceRows: [link.from.row, link.to.row], caption: `${link.from.label} → ${link.to.label}` }))
  const summary = `${model.tasks.length} 个任务 · ${model.resources.filter(resource => model.tasks.some(task => task.resources.includes(resource))).length} 个已知资源 · ${model.dependencies.length} 条任务依赖${model.hiddenDependencies ? ` · ${model.hiddenDependencies} 条前置依赖在筛选外` : ''}`
  return { summary, option: {
    animation: false, color: palette.colors, backgroundColor: 'transparent', textStyle: { color: palette.text, fontFamily: 'sans-serif' },
    grid: { left: 130, right: 24, top: 32, bottom: 48 },
    legend: { show: option.showLegend, type: 'scroll', top: 0, textStyle: { color: palette.muted }, data: [{ name: '计划与进度', icon: 'rect' }, ...(showActual ? [{ name: '实际', icon: 'emptyRect' }] : []), ...(links.length ? [{ name: '任务依赖', icon: 'arrow' }] : [])] },
    xAxis: { type: 'time', axisLabel: { hideOverlap: true, color: palette.muted, formatter: (value: number) => format(value) }, axisLine: { lineStyle: { color: palette.border } }, splitNumber: 4 },
    yAxis: { type: 'category', inverse: true, data: lanes.map(lane => lane.key), axisLabel: { color: palette.muted, width: 116, overflow: 'truncate', formatter: (key: string) => lanes.find(lane => lane.key === key)?.label || key }, axisLine: { lineStyle: { color: palette.border } } },
    dataZoom: [{ type: 'slider', xAxisIndex: 0, bottom: 4, height: 16, filterMode: 'weakFilter', showDataShadow: false }, { type: 'slider', yAxisIndex: 0, right: 0, top: 32, bottom: 48, width: 12, startValue: 0, endValue: Math.min(5, Math.max(0, lanes.length - 1)), filterMode: 'weakFilter', showDetail: false }, { type: 'inside', yAxisIndex: 0, zoomOnMouseWheel: false, moveOnMouseWheel: true, moveOnMouseMove: false, filterMode: 'weakFilter' }],
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true, backgroundColor: palette.surface, borderColor: palette.border, textStyle: { color: palette.text }, formatter: (params: any) => {
      const { task, lane, link } = params.data
      if (link) return `${link.from.label} → ${link.to.label}\n${link.type} · 间隔 ${link.lagMinutes} 分钟\n${link.violated ? '计划依赖约束冲突' : '计划满足此依赖约束'}`
      const endDifference = task.actualEnd === null ? null : (task.actualEnd - task.end) / 60000
      return `${task.label} · ${task.status}\n计划 ${format(task.start)} → ${format(task.end)}${task.start === task.end ? '（里程碑）' : ''}\n进度 ${task.progress === null ? '未知' : `${formatNumber(task.progress)}%`}\n实际 ${format(task.actualStart)} → ${format(task.actualEnd)}${endDifference === null ? '' : `\n实际结束偏差 ${endDifference >= 0 ? '+' : ''}${formatNumber(endDifference)} 分钟`}\n资源 ${task.resources.length ? task.resources.map((resource: Resource) => resource.label).join('、') : task.resourceState === 'unknown' ? '未知' : '未分配'}${lane.peak === null ? '' : `\n该资源计划同时占用峰值 ${lane.peak}（未提供容量，非超载判断）`}`
    } },
    series: [{ type: 'custom', name: '计划与进度', itemStyle: { color: palette.accent }, clip: true, encode: { x: [1, 2], y: 0 }, renderItem: (params: any, api: any) => body(params, api), data: items },
      ...(showActual ? [{ type: 'custom', name: '实际', itemStyle: { color: palette.accent }, clip: true, encode: { x: [1, 2], y: 0 }, renderItem: (params: any, api: any) => body(params, api, true), data: items.map(item => ({ ...item, value: [item.value[0], item.task.actualStart, item.task.actualEnd] })) }] : []),
      ...(links.length ? [{ type: 'custom', name: '任务依赖', itemStyle: { color: palette.muted }, clip: true, z: 4, encode: { x: [1, 2], y: [0, 3] }, data: linkItems, renderItem: (params: any, api: any) => {
        const link = links[params.dataIndex], from = api.coord([api.value(1), api.value(3)]), to = api.coord([api.value(2), api.value(0)]), elbow = from[0] + 10, stroke = link.violated ? palette.danger : palette.muted
        return { type: 'group', clipPath: { type: 'rect', shape: { x: params.coordSys.x, y: params.coordSys.y, width: params.coordSys.width, height: params.coordSys.height } }, children: [{ type: 'polyline', shape: { points: [from, [elbow, from[1]], [elbow, to[1]], to] }, style: { stroke, fill: 'none', lineWidth: 1.5 } }, { type: 'polygon', shape: { points: [to, [to[0] - 5, to[1] - 3], [to[0] - 5, to[1] + 3]] }, style: { fill: stroke } }] }
      } }] : [])]
  } as EChartsOption }
}
