import type { InsightTheme } from '../../charts/analysis/types'
import type { IndustrialHostState } from '../../w3d/industrial/model'

export interface CameraObject {
  id: string
  entityId?: string
  name: string
  type: string
  position: number[]
  size?: number[]
  issue?: string
  offline?: boolean
  complete?: boolean
  status?: string
}
export interface CameraSource {
  ref: string
  name: string
  deviceCode: string
  area: string
  source: 'demo' | 'planned' | 'formal'
  position: number[]
  range: number
  linkedEntityIds: string[]
  featureRef: string
  url: string
  protocol: string
  configuredStatus: string
  connection: 'online' | 'offline' | 'unknown'
  updatedAt: number | null
  alarms: Array<{ id: string; message: string; entityId?: string }> | null
  alarmsUpdatedAt: number | null
  associatedObjectRefs: string[]
}
export interface CameraSnapshot {
  context: IndustrialHostState
  serverNowMs: number
  configVersion: string
  sources: CameraSource[]
  objects: CameraObject[]
}
export interface CameraBrowserOption {
  heading: string
  themePreset: InsightTheme
  density: 'compact' | 'standard' | 'comfortable'
  dataMode: 'pending' | 'sample' | 'bound'
  sceneRef: string
  wallRef: string
  interactionScope: string
  mode: 'all' | 'nearby' | 'favorites' | 'patrol'
  nearbyEntityRef: string
  pageSize: number
  tourIntervalSeconds?: number
  showActions: boolean
  currentCamera: string | null
}
export const sourceLabels = { demo: '模拟点位', planned: '规划点位', formal: '正式配置' }
export const connectionLabels = { online: '在线', offline: '离线', unknown: '未知' }
export const playable = (point: CameraSource) =>
  point.connection !== 'offline' && (point.protocol === 'simulation' || ['file', 'hls', 'flv'].includes(point.protocol) && !!point.url)
