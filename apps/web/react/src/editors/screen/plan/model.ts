import { analysisNumeric as numeric, record } from '@w3d/screen-core';
import type { AnalysisRow } from '@w3d/screen-core';
import { entityKey } from '../monitor/data'
import type { MonitorFields, MonitorOption } from '../monitor/types'

export type PlanPoint = [number, number]
export type Coordinate3 = [number, number, number]
export interface FloorPlan {
  id: string; name: string; imageUrl: string; resourceId: string; width: number; height: number
  calibration: { origin: Coordinate3; axisX: Coordinate3; axisY: Coordinate3 } | null
  sceneBuildingRef?: string; sceneFloorRef?: string
  dxfUrl?: string; sourceHash?: string
}
export interface PlanFields extends MonitorFields {
  floor: string; x: string; y: string; region: string; position: string; sceneEntity: string; sceneFeature: string
}
export interface FloorPlanOption extends Omit<MonitorOption, 'fields'> {
  mode?: 'view' | 'point-edit'
  fields: PlanFields; floors: FloorPlan[]; activeFloor: string; sceneRef: string; featureRef: string
  coordinateMode: 'plan' | 'scene'; showLabels: boolean; autoFocus: boolean; currentEntity: unknown
}
export interface PlanNode { key: string; label: string; floor: string; point: PlanPoint; polygon: PlanPoint[] | null; row: AnalysisRow; sceneEntity: string; sceneFeature: string }
export const planFields: PlanFields = { entity: 'entity', parent: 'parent', name: 'name', status: 'status', time: 'time', eventId: 'eventId', message: 'message', floor: 'floor', x: 'x', y: 'y', region: 'region', position: 'position', sceneEntity: 'sceneEntity', sceneFeature: 'sceneFeature' }
const dot = (a: Coordinate3, b: Coordinate3) => a.reduce((sum, value, index) => sum + value * b[index], 0)
const vector = (value: unknown): value is Coordinate3 => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)

export function planToScene(point: PlanPoint, calibration: FloorPlan['calibration']): Coordinate3 {
  if (!point.every(Number.isFinite)) throw new Error('平面坐标无效')
  projectToPlan(calibration?.origin, calibration)
  return calibration!.origin.map((value, index) => value + calibration!.axisX[index] * point[0] + calibration!.axisY[index] * point[1]) as Coordinate3
}

export function projectToPlan(position: unknown, calibration: FloorPlan['calibration']): PlanPoint {
  if (!calibration || !vector(calibration.origin) || !vector(calibration.axisX) || !vector(calibration.axisY)) throw new Error('三维坐标模式需要完整的平面标定')
  const values = Array.isArray(position) ? position : [record(position).x, record(position).y, record(position).z]
  if (!vector(values)) throw new Error('实体缺少有效三维坐标')
  const { origin, axisX, axisY } = calibration
  const xx = dot(axisX, axisX), xy = dot(axisX, axisY), yy = dot(axisY, axisY)
  const determinant = xx * yy - xy * xy
  if (!Number.isFinite(determinant) || xx === 0 || yy === 0 || determinant <= Number.EPSILON * xx * yy) throw new Error('平面标定的两个轴不能为零或共线')
  const delta = values.map((value, index) => value - origin[index]) as Coordinate3
  const dx = dot(delta, axisX), dy = dot(delta, axisY)
  return [(dx * yy - dy * xy) / determinant, (dy * xx - dx * xy) / determinant]
}

export function planNodes(rows: AnalysisRow[], option: FloorPlanOption): PlanNode[] {
  const floors = new Map<string, FloorPlan>()
  for (const floor of option.floors) {
    if (!floor.id || floors.has(floor.id)) throw new Error('楼层引用必须唯一且非空')
    if (![floor.width, floor.height].every(value => Number.isFinite(value) && value > 0)) throw new Error(`${floor.name} 需要有效的平面宽高`)
    floors.set(floor.id, floor)
  }
  const seen = new Set<string>()
  return rows.map(row => {
    const fields = option.fields
    const key = entityKey(row[fields.entity])
    if (key === null || seen.has(key)) throw new Error('平面实体引用缺失或重复')
    seen.add(key)
    const floor = floors.get(String(row[fields.floor] ?? ''))
    if (!floor) throw new Error(`实体 ${String(row[fields.entity])} 未映射到已配置楼层`)
    let polygon: PlanPoint[] | null = null
    const region = row[fields.region]
    if (region !== null && region !== undefined && region !== '') {
      if (!Array.isArray(region) || region.length < 3 || region.some(point => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))) throw new Error('区域需要至少三个有效的平面坐标点')
      polygon = region as PlanPoint[]
    }
    let point: PlanPoint
    if (polygon) point = [polygon.reduce((sum, value) => sum + value[0], 0) / polygon.length, polygon.reduce((sum, value) => sum + value[1], 0) / polygon.length]
    else if (option.coordinateMode === 'scene') point = projectToPlan(row[fields.position], floor.calibration)
    else {
      const x = numeric(row[fields.x]), y = numeric(row[fields.y])
      if (x === null || y === null) throw new Error('实体需要有效平面坐标，缺失值不能当作 0')
      point = [x, y]
    }
    if ((polygon || [point]).some(([x, y]) => x < 0 || y < 0 || x > floor.width || y > floor.height)) throw new Error(`实体 ${String(row[fields.entity])} 的坐标超出平面范围`)
    const reference = (value: unknown) => entityKey(value) === null ? '' : String(value)
    return { key, label: String(row[fields.name] ?? row[fields.entity]), floor: floor.id, point, polygon, row, sceneEntity: reference(row[fields.sceneEntity]), sceneFeature: reference(row[fields.sceneFeature]) || option.featureRef }
  })
}

export function mappedPlanFloor(floors: FloorPlan[], buildingRef: string, floorRef: string) {
  const matches = floors.filter(floor => floor.sceneBuildingRef === buildingRef && floor.sceneFloorRef === floorRef)
  if (matches.length > 1) throw new Error('同一三维楼层映射到多个平面资源，请修正楼层映射')
  return matches[0] || null
}

export interface PlanRect { x: number; y: number; w: number; h: number }
export interface PlanLabel { x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string }

export function planRenderRect(view: PlanRect, size: { w: number; h: number }): PlanRect {
  // 只扩展显示域，为固定像素的标记和标签留边；业务点位和缩放／平移范围保持原坐标。
  const width = Math.max(1, size.w), height = Math.max(1, size.h)
  const margin = Math.min(32, Math.min(width, height) / 4)
  const padding = Math.max(margin * view.w / (width - margin * 2), margin * view.h / (height - margin * 2))
  return { x: view.x - padding, y: view.y - padding, w: view.w + padding * 2, h: view.h + padding * 2 }
}

export function planLabels(nodes: PlanNode[], selected: Set<string>, marker: number, measure: (label: string) => number, viewport?: PlanRect) {
  const boxes: PlanRect[] = [], labels = new Map<string, PlanLabel>()
  for (const node of [...nodes].sort((a, b) => Number(selected.has(b.key)) - Number(selected.has(a.key)))) {
    const [x, pointY] = node.point
    if (viewport && (x < viewport.x || x > viewport.x + viewport.w || pointY < viewport.y || pointY > viewport.y + viewport.h)) continue
    let anchor: PlanLabel['anchor'] = 'middle', text = node.label, width = measure(text)
    if (viewport) {
      const left = viewport.x + marker * 0.4, right = viewport.x + viewport.w - marker * 0.4
      const spaceLeft = x - left, spaceRight = right - x, centered = Math.min(spaceLeft, spaceRight) * 2
      if (width > centered) {
        if (spaceRight > centered && spaceRight >= spaceLeft) anchor = 'start'
        else if (spaceLeft > centered) anchor = 'end'
      }
      const available = anchor === 'start' ? right - x : anchor === 'end' ? x - left : Math.min(x - left, right - x) * 2
      if (width > available) {
        const chars = Array.from(text)
        let low = 0, high = chars.length
        while (low < high) {
          const count = Math.ceil((low + high) / 2)
          if (measure(chars.slice(0, count).join('') + '…') <= available) low = count
          else high = count - 1
        }
        text = chars.slice(0, low).join('') + '…'; width = measure(text)
        if (width > available) continue
      }
    }
    const y = viewport ? Math.max(viewport.y + marker * 2, pointY - marker * 2.1) : pointY - marker * 2.1
    const box = { x: x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0) - marker * 0.4, y: y - marker * 1.9, w: width + marker * 0.8, h: marker * 2.5 }
    if (boxes.some(other => box.x < other.x + other.w && box.x + box.w > other.x && box.y < other.y + other.h && box.y + box.h > other.y)) continue
    boxes.push(box); labels.set(node.key, { x, y, anchor, text })
  }
  return labels
}

export function planLabelKeys(nodes: PlanNode[], selected: Set<string>, marker: number, measure: (label: string) => number) {
  return new Set(planLabels(nodes, selected, marker, measure).keys())
}

export function floorPlanSample() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600" viewBox="0 0 1000 600"><rect width="1000" height="600" fill="#142738"/><g fill="#213c50" stroke="#7397b0" stroke-width="4"><path d="M60 60H450V240H60Z"/><path d="M550 60H940V240H550Z"/><path d="M60 360H450V540H60Z"/><path d="M550 360H940V540H550Z"/></g><g fill="#a8bfd0" font-size="24" font-family="sans-serif"><text x="90" y="105">A</text><text x="580" y="105">B</text><text x="90" y="405">C</text><text x="580" y="405">D</text><text x="450" y="310">通道</text></g></svg>`
  const imageUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  return {
    floors: ['sample-1', 'sample-2'].map((id, index): FloorPlan => ({ id, name: `示例 ${index + 1} 层`, imageUrl, resourceId: '', width: 1000, height: 600, calibration: null })),
    dataset: { source: [
      { entity: 'sample-pump', floor: 'sample-1', name: '循环泵 P-01', x: 240, y: 150, status: 'running', sceneEntity: '', sceneFeature: '' },
      { entity: 'sample-fan', floor: 'sample-1', name: '送风机 F-02', x: 750, y: 150, status: 'alarm', sceneEntity: '', sceneFeature: '' },
      { entity: 'sample-room', floor: 'sample-1', name: '检修区域', region: [[80, 380], [430, 380], [430, 520], [80, 520]], status: 'maintenance', sceneEntity: '', sceneFeature: '' },
      { entity: 'sample-meter', floor: 'sample-2', name: '配电柜 E-01', x: 700, y: 440, status: null, sceneEntity: '', sceneFeature: '' }
    ] }
  }
}
