import type { IndustrialSessionCommand } from '@w3d/contracts/schemas'
import type { InsightTheme } from '../../charts/analysis/types'
import type { IndustrialHostState } from '../../w3d/industrial/model'

export interface IndustrialControlOption {
  heading: string
  presentation?: 'standard' | 'alumina-sidebar' | 'alumina-cockpit'
  timeOrigin?: string
  themePreset: InsightTheme
  density: string
  runtimeMode?: 'generic' | 'industrial'
  sceneRef: string
  productionRef?: string
  patrolRef?: string
  trackerRef?: string
  interactionScope?: string
  followSelection?: boolean
  dataMode: 'pending' | 'sample' | 'bound'
  currentSeconds?: number | null
  currentDomain?: 'operations' | 'production' | null
  currentEntity?: string | null
  isPlaying?: boolean
}
export interface AvailableCommand { command: IndustrialSessionCommand; enabled: boolean; reason: string }
export interface RuntimeEntity {
  id: string; name: string; type: string; status: string; issue?: string
  offline?: boolean; paused?: boolean; returning?: boolean; complete?: boolean
  progress?: number; speed?: number; height?: number; battery?: number; lastSeen?: number
  route?: { id: string; name: string }
  inspectionTarget?: { entityId?: string; name?: string }
}
export interface ControlClock { seconds: number; durationSeconds: number; playing: boolean; replay: boolean; rate: 1 | 5 | 20 }
export interface IndustrialControls {
  sessionId: string; configVersion: string; generation: number; version: number; mode: 'operations' | 'production'
  operations: ControlClock; production: ControlClock; operationsScenario: 'normal' | 'incident'
  objects: RuntimeEntity[]
  actions: Record<string, AvailableCommand>
  rates: Array<AvailableCommand & { value: 1 | 5 | 20 }>
  scenarios: Array<AvailableCommand & { value: 'normal' | 'incident' }>
  recoveries: Array<AvailableCommand & { id: string }>
  inspectors: Array<{ id: string; entity: RuntimeEntity; actions: Record<string, AvailableCommand>; routes: Array<AvailableCommand & { id: string; name: string }> }>
}
export interface VisualSource {
  ref: string; name: string
  status: {
    ready: boolean; error?: string | null; selectedId?: string | null
    entities?: RuntimeEntity[]
    tracks?: { history: boolean; future: boolean; all: boolean; range: 'recent' | 'mission' }
    view?: { owner?: string | null; mode: 'none' | 'external' | 'monitor'; entityId: string | null }
    runtimeFollow?: { owner: string | null; entityId: string | null }
    viewRef?: string; category?: string
    visibility?: { revision: number; filterIds: string[] | null; filterOwner: string | null; overrides: Array<{ id: string; visible: boolean; owner: string; revision: number }>; entities: Array<{ id: string; visible: boolean; rendered?: boolean; sourceVisible: boolean; categoryVisible: boolean; filtered: boolean; manualVisible: boolean }> }
  }
}
export interface IndustrialControlSnapshot {
  context: IndustrialHostState
  controls: IndustrialControls | null
  patrols: VisualSource[]
  trackers: VisualSource[]
}
export type IndustrialVisualCommand =
  | { action: 'inspect' }
  | { action: 'select' | 'focus'; kind: 'tracker' | 'patrol'; featureRef: string; entityRef: string }
  | { action: 'category'; kind: 'tracker' | 'patrol'; featureRef: string; category: string }
  | { action: 'clearSelection'; kind: 'tracker' | 'patrol'; featureRef: string }
  | { action: 'visibilityFilter'; kind: 'tracker' | 'patrol'; featureRef: string; ids: string[] | null; owner: string }
  | { action: 'entityVisibility'; kind: 'tracker' | 'patrol'; featureRef: string; entityRef: string; visible: boolean; owner: string }
  | { action: 'restoreVisibility'; kind: 'tracker' | 'patrol'; featureRef: string; owner: string }
  | { action: 'tracks'; kind: 'patrol'; featureRef: string; tracks: { history?: boolean; future?: boolean; all?: boolean; range?: 'recent' | 'mission' } }
  | { action: 'view'; kind: 'patrol'; featureRef: string; entityRef: string; mode: 'external' | 'monitor'; owner: string }
  | { action: 'follow'; kind: 'tracker'; featureRef: string; entityRef: string; owner: string }
  | { action: 'release'; kind: 'patrol' | 'tracker'; featureRef: string; owner: string }

export function uniqueSource(sources: VisualSource[], ref = '') {
  const matches = ref ? sources.filter(source => source.ref === ref) : sources
  return matches.length === 1 ? matches[0] : null
}
export function elapsed(seconds: number | null | undefined) {
  return typeof seconds === 'number' && Number.isFinite(seconds)
    ? `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
    : '--:--'
}
