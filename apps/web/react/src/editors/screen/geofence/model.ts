import { analysisRows as rowsOf, analysisTimestamp as timestamp, record } from '@w3d/screen-core';
import { buildGeofenceSample } from '@w3d/contracts/schemas'
import type { AnalysisRow, DataRecord } from '@w3d/screen-core';
import { entityKey } from '../monitor/data'
import { monitorFields } from '../monitor/samples'
import type { MonitorFields, MonitorOption } from '../monitor/types'

type Reference = string | number
export type FencePoint = [number, number]
export type FenceEventType = 'enter' | 'exit' | 'dwell'
export interface FenceFields extends MonitorFields { fence: string }
export interface GeofenceOption extends Omit<MonitorOption, 'fields'> {
  fields: FenceFields; eventSource: 'positions' | 'provided'; sceneRef: string; timeScope: string
  currentFence: unknown; currentEvent: string; pageSize: number
}
export interface FencePosition {
  entity: Reference; key: string; name: string; at: number; point: FencePoint
  sceneEntity: string; sceneFeature: string
}
export interface FenceEvent extends Omit<FencePosition, 'point'> {
  id: string; type: FenceEventType; durationSeconds: number | null; origin: 'positions' | 'provided'
}
export interface FenceDefinition {
  ref: Reference; key: string; name: string; coordinateSystem: string; unit: string; polygon: FencePoint[]
  asOf: number; sceneFeature: string; rule: { enter: boolean; exit: boolean; dwellSeconds: number | null; maxGapSeconds: number }
  positions: FencePosition[]; events: FenceEvent[]
}
export interface FenceState { entity: Reference; key: string; name: string; position: FencePosition | null; state: 'inside' | 'outside' | 'unknown' }
export const fenceFields: FenceFields = { ...monitorFields, fence: 'fence' }
export const fenceEventNames: Record<FenceEventType, string> = { enter: '进入', exit: '离开', dwell: '停留' }
const reference = (value: unknown, label: string): Reference => {
  if (entityKey(value) === null) throw new Error(`${label}必须是非空字符串或有限数字`)
  return value as Reference
}
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const sceneReference = (value: unknown) => value === undefined || value === null || value === '' ? '' : String(reference(value, '场景引用'))
function time(value: unknown, label: string) { const result = timestamp(value); if (result === null || !Number.isFinite(new Date(result).getTime())) throw new Error(`${label}需要有效毫秒时间戳或带时区的日期`); return result }
function point(value: unknown): FencePoint {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) throw new Error('坐标必须是两个有限数字，缺失值不能当作 0')
  return [value[0], value[1]]
}
const cross = (a: FencePoint, b: FencePoint, c: FencePoint) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
function onSegment(p: FencePoint, a: FencePoint, b: FencePoint) {
  const tolerance = Number.EPSILON * 16 * Math.max(1, Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) ** 2
  return Math.abs(cross(a, b, p)) <= tolerance && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1])
}
function intersects(a: FencePoint, b: FencePoint, c: FencePoint, d: FencePoint) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 || onSegment(a, c, d) || onSegment(b, c, d) || onSegment(c, a, b) || onSegment(d, a, b)
}
export function fencePolygon(value: unknown): FencePoint[] {
  if (!Array.isArray(value)) throw new Error('围栏需要多边形坐标数组')
  const ring = value.map(point)
  if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop()
  if (ring.length < 3 || new Set(ring.map(p => JSON.stringify(p))).size !== ring.length) throw new Error('围栏至少需要三个不重复的顶点')
  const area = ring.reduce((sum, p, i) => sum + cross(ring[0], p, ring[(i + 1) % ring.length]), 0)
  if (!Number.isFinite(area) || area === 0) throw new Error('围栏面积必须大于 0')
  for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
    if (j === i + 1 || i === 0 && j === ring.length - 1) continue
    if (intersects(ring[i], ring[(i + 1) % ring.length], ring[j], ring[(j + 1) % ring.length])) throw new Error('围栏边界不能自交或重叠')
  }
  return ring
}
export function insideFence(p: FencePoint, ring: FencePoint[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if (onSegment(p, a, b)) return true
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}
export function fenceDefinitions(rows: AnalysisRow[], option: GeofenceOption): FenceDefinition[] {
  if (!['positions', 'provided'].includes(option.eventSource)) throw new Error('请选择位置判定或业务事件来源')
  const seen = new Set<string>()
  return rows.map(row => {
    const ref = reference(row[option.fields.fence], '围栏引用'), key = entityKey(ref)!
    if (seen.has(key)) throw new Error('围栏引用重复')
    seen.add(key)
    const coordinateSystem = text(row.coordinateSystem), unit = text(row.unit)
    if (!coordinateSystem || !['m', 'cm', 'px'].includes(unit)) throw new Error('需声明平面坐标系与 m／cm／px 单位；经纬度必须先投影')
    const polygon = fencePolygon(row.polygon), rule = row.rule as FenceDefinition['rule'] | undefined
    if (!rule || typeof rule.enter !== 'boolean' || typeof rule.exit !== 'boolean' || !(Number.isFinite(rule.maxGapSeconds) && rule.maxGapSeconds > 0) || !(rule.dwellSeconds === null || Number.isFinite(rule.dwellSeconds) && rule.dwellSeconds >= 0)) throw new Error('规则需声明进入／离开开关、停留秒数（null 关闭）和正数采样间隔上限')
    const asOf = time(row.asOf, '数据截止时间 asOf'), positionIds = new Set<string>()
    if (!Array.isArray(row.positions)) throw new Error('positions 必须是位置数组；无位置使用空数组')
    const positions = row.positions.map((value: unknown): FencePosition => {
      const raw = record(value)
      if (!value || typeof value !== 'object') throw new Error('位置记录必须是对象')
      const entity = reference(raw.entity, '实体引用'), entityId = entityKey(entity)!, at = time(raw.at, '位置时间')
      if (raw.coordinateSystem !== coordinateSystem || raw.unit !== unit) throw new Error('位置与围栏的坐标系及单位必须一致')
      if (at > asOf) throw new Error('位置时间不能晚于数据截止时间')
      const id = JSON.stringify([entity, at])
      if (positionIds.has(id)) throw new Error('同一实体同一时间只能有一个位置')
      positionIds.add(id)
      return { entity, key: entityId, name: String(raw.name ?? entity), at, point: point(raw.point), sceneEntity: sceneReference(raw.sceneEntity), sceneFeature: sceneReference(raw.sceneFeature) }
    }).sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
    const eventIds = new Set<string>()
    if (option.eventSource === 'provided' && !Array.isArray(row.events)) throw new Error('业务事件模式需要 events 数组，空数组表示没有事件')
    const events = (option.eventSource === 'provided' ? row.events as DataRecord[] : []).map((raw): FenceEvent => {
      if (!raw || typeof raw !== 'object') throw new Error('业务事件必须是对象')
      const id = entityKey(reference(raw.id, '事件引用'))!, entity = reference(raw.entity, '事件实体'), at = time(raw.at, '事件时间')
      if (eventIds.has(id) || at > asOf) throw new Error('业务事件引用不能重复，时间不能晚于数据截止时间')
      if (!['enter', 'exit', 'dwell'].includes(String(raw.type))) throw new Error('业务事件类型必须为 enter／exit／dwell')
      if (raw.durationSeconds !== undefined && raw.durationSeconds !== null && !(typeof raw.durationSeconds === 'number' && Number.isFinite(raw.durationSeconds) && raw.durationSeconds >= 0)) throw new Error('停留时长必须为非负秒数或 null')
      eventIds.add(id)
      return { id, entity, key: entityKey(entity)!, name: String(raw.name ?? entity), at, type: raw.type as FenceEventType, durationSeconds: raw.durationSeconds as number | null | undefined ?? null, origin: 'provided', sceneEntity: sceneReference(raw.sceneEntity), sceneFeature: sceneReference(raw.sceneFeature) }
    })
    return { ref, key, name: String(row[option.fields.name] ?? ref), coordinateSystem, unit, polygon, asOf, rule: { ...rule }, sceneFeature: sceneReference(row.sceneFeature), positions, events }
  })
}
export function evaluateFence(fence: FenceDefinition, eventSource: GeofenceOption['eventSource'], at = fence.asOf) {
  const groups = new Map<string, FencePosition[]>()
  for (const position of fence.positions) { if (!groups.has(position.key)) groups.set(position.key, []); groups.get(position.key)!.push(position) }
  const events: FenceEvent[] = [], states: FenceState[] = []
  for (const [key, positions] of groups) {
    let last: FencePosition | null = null, previous: boolean | null = null, since: number | null = null, dwelled = false
    for (const position of positions) {
      if (position.at > at) break
      // 缺口后重新建立观测段；不跨缺口推断进出，也不把首次出现在围栏内视为进入事件。
      if (last && position.at - last.at > fence.rule.maxGapSeconds * 1000) { previous = null; since = null; dwelled = false }
      const inside = insideFence(position.point, fence.polygon)
      const emit = (type: FenceEventType, durationSeconds: number | null = null) => events.push({ ...position, id: JSON.stringify([fence.ref, position.entity, type, position.at]), type, durationSeconds, origin: 'positions' })
      if (inside) {
        if (previous !== true) { since = position.at; dwelled = false; if (previous === false && fence.rule.enter) emit('enter') }
        if (!dwelled && since !== null && fence.rule.dwellSeconds !== null && position.at - since >= fence.rule.dwellSeconds * 1000) { emit('dwell', (position.at - since) / 1000); dwelled = true }
      } else {
        if (previous === true && fence.rule.exit) emit('exit', since === null || !last ? null : (last.at - since) / 1000)
        since = null; dwelled = false
      }
      previous = inside; last = position
    }
    if (last) states.push({ entity: last.entity, key, name: last.name, position: last, state: at - last.at > fence.rule.maxGapSeconds * 1000 ? 'unknown' : previous ? 'inside' : 'outside' })
  }
  const selected = eventSource === 'provided' ? fence.events.filter(event => event.at <= at) : events
  return { states, events: selected.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)), at }
}
export function geofenceSample() {
  return buildGeofenceSample()
}

export function resolveFenceSelection(fences: FenceDefinition[], current: unknown) {
  return fences.some(item => item.key === entityKey(current)) ? current : fences[0]?.ref ?? null
}

export function applyGeofenceSelection(option: GeofenceOption) {
  let fences: FenceDefinition[] = []
  // 只同步已有默认选择；来源错误仍由组件的解析状态展示，不改原始数据。
  try { if (option.dataMode !== 'pending') fences = fenceDefinitions(rowsOf(option.dataset), option) } catch { fences = [] }
  const next = resolveFenceSelection(fences, option.currentFence)
  if (!Object.is(next, option.currentFence)) { option.currentFence = next; option.currentEvent = '' }
}
