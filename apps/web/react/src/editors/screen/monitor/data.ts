import { analysisTimestamp as timestamp, recordIdentities } from '@w3d/screen-core'
import type { AnalysisRow, AnalysisSelection } from '@w3d/screen-core'
import type { EntityNode, EventRecord, MonitorFields } from './types'

export function entityKey(value: unknown): string | null {
  return typeof value === 'string' && value.trim() || typeof value === 'number' && Number.isFinite(value)
    ? JSON.stringify(value) : null
}

export function indexEntities(rows: AnalysisRow[], fields: MonitorFields): Map<string, EntityNode> {
  const nodes = new Map<string, EntityNode>()
  for (const row of rows) {
    const key = entityKey(row[fields.entity])
    if (key === null) throw new Error('实体引用不能为空，且必须是字符串或数字')
    if (nodes.has(key)) throw new Error(`实体引用重复：${String(row[fields.entity])}`)
    nodes.set(key, { key, label: String(row[fields.name] ?? row[fields.entity]), row, parentKey: null })
  }
  return nodes
}

export function reconcileEntitySelection(selection: AnalysisSelection, rows: AnalysisRow[], fields: MonitorFields, records: boolean): AnalysisSelection | null {
  let nodes: Map<string, EntityNode>
  try { nodes = indexEntities(rows, fields) } catch { return null }
  const selected = selection.rows.map(row => {
    const key = entityKey(row[fields.entity])
    return key === null ? undefined : nodes.get(key)?.row
  })
  if (!selected.length || selected.some(row => !row)) return null
  const current = selected as AnalysisRow[]
  if (records) {
    const identities = recordIdentities(current, fields.eventId)
    if (identities.error || !selection.recordValues || identities.values.length !== selection.recordValues.length ||
      identities.values.some((value, index) => !Object.is(value, selection.recordValues![index]))) return null
  }
  const root = current.find(row => Object.is(row[fields.entity], selection.value))
  const label = root ? String(root[fields.name] ?? root[fields.entity]) : selection.label
  return label === selection.label && JSON.stringify(current) === JSON.stringify(selection.rows) ? selection : { ...selection, label, rows: current }
}

export function reconcileEventSelection(selection: AnalysisSelection, events: EventRecord[], fields: MonitorFields): AnalysisSelection | null {
  if (selection.rows.length !== 1) return null
  const key = entityKey(selection.rows[0][fields.eventId])
  const event = key === null ? undefined : events.find(item => item.key === key)
  if (!event || selection.recordValues && (selection.recordValues.length !== 1 || !Object.is(selection.recordValues[0], event.row[fields.eventId]))) return null
  const value = event.row[fields.entity], label = String(event.row[fields.message] ?? ''), entityValues = entityKey(value) === null ? [] : [value]
  if (label === selection.label && Object.is(value, selection.value) && JSON.stringify(entityValues) === JSON.stringify(selection.entityValues || []) && JSON.stringify([event.row]) === JSON.stringify(selection.rows)) return selection
  const next = { ...selection, label, value, rows: [event.row] }
  if (entityValues.length) next.entityValues = entityValues
  else delete next.entityValues
  return next
}

export function buildEntityTree(rows: AnalysisRow[], fields: MonitorFields) {
  const nodes = indexEntities(rows, fields)
  const roots: EntityNode[] = []
  for (const node of nodes.values()) {
    const parentValue = node.row[fields.parent]
    if (parentValue === null || parentValue === undefined || parentValue === '') { roots.push(node); continue }
    const parentKey = entityKey(parentValue)
    const parent = parentKey === null ? undefined : nodes.get(parentKey)
    if (!parent) throw new Error(`父实体不存在：${String(parentValue)}`)
    node.parentKey = parent.key
    if (!parent.children) parent.children = []
    parent.children.push(node)
  }
  // 父链只访问一次，避免深层组织树递归溢出；循环引用不能冒充根节点。
  const complete = new Set<string>()
  for (const node of nodes.values()) {
    const path = new Set<string>()
    let current: EntityNode | undefined = node
    while (current && !complete.has(current.key)) {
      if (path.has(current.key)) throw new Error(`实体层级存在循环：${current.label}`)
      path.add(current.key)
      current = current.parentKey === null ? undefined : nodes.get(current.parentKey)
    }
    for (const key of path) complete.add(key)
  }
  return { roots, nodes }
}

export function descendantRows(node: EntityNode, includeChildren: boolean): AnalysisRow[] {
  const result: AnalysisRow[] = []
  const stack = [node]
  while (stack.length) {
    const current = stack.pop()!
    result.push(current.row)
    if (includeChildren && current.children) stack.push(...current.children)
  }
  return result
}

export function reconcileTreeSelection(selection: AnalysisSelection, tree: { nodes: Map<string, EntityNode>; error: string }, fields: MonitorFields, includeChildren: boolean, records: boolean): AnalysisSelection | null {
  const key = entityKey(selection.value), root = key === null ? undefined : tree.nodes.get(key)
  if (tree.error || !root) return null
  const rows = descendantRows(root, includeChildren), entityValues = rows.map(row => row[fields.entity])
  let recordValues: unknown[] | undefined
  if (records) {
    const identities = recordIdentities(rows, fields.eventId)
    if (identities.error || !selection.recordValues || selection.rows.length !== rows.length || selection.recordValues.length !== rows.length) return null
    const previous = new Map(selection.rows.map((row, index) => [entityKey(row[fields.entity]), selection.recordValues![index]]))
    if (previous.size !== rows.length || rows.some((row, index) => !previous.has(entityKey(row[fields.entity])) || !Object.is(previous.get(entityKey(row[fields.entity])), identities.values[index]))) return null
    recordValues = identities.values
  }
  if (root.label === selection.label && JSON.stringify(rows) === JSON.stringify(selection.rows) && JSON.stringify(entityValues) === JSON.stringify(selection.entityValues) && (!records || JSON.stringify(recordValues) === JSON.stringify(selection.recordValues))) return selection
  return { ...selection, label: root.label, rows, entityValues, ...(records ? { recordValues } : {}) }
}

export function mergeEvents(previous: EventRecord[], incoming: AnalysisRow[], fields: MonitorFields, limit: number): EventRecord[] {
  const records = new Map(previous.map(record => [record.key, record]))
  for (const row of incoming) {
    const key = entityKey(row[fields.eventId])
    const time = timestamp(row[fields.time])
    if (key === null) throw new Error('事件需要稳定的事件 ID，不能用行号去重')
    if (time === null) throw new Error('事件时间需要毫秒时间戳或带时区的日期时间')
    records.set(key, { key, time, row: { ...row } })
  }
  return [...records.values()].sort((a, b) => b.time - a.time || a.key.localeCompare(b.key)).slice(0, limit)
}

export function eventTimeLabel(time: number, timeZone: string): string {
  return new Intl.DateTimeFormat('zh-CN', { timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(time)
}
