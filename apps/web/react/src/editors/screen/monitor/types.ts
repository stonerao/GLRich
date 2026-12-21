import type { AnalysisRow } from '@w3d/screen-core'
import type { InsightTheme } from '../charts/analysis/theme-types'
import type { StatusRule } from './status'

export type MonitorKind = 'EntityTree' | 'StatusMatrix' | 'EventFeed'
export interface MonitorFields {
  entity: string
  parent: string
  name: string
  status: string
  time: string
  eventId: string
  message: string
}
export interface MonitorOption {
  heading: string
  themePreset: InsightTheme
  density: 'compact' | 'standard' | 'comfortable'
  dataMode: 'sample' | 'pending' | 'bound'
  monitorSourcePaused?: boolean
  dataset: { source: AnalysisRow[] } | null
  fields: MonitorFields
  statusRules: StatusRule[]
  interactionScope: string
  updatedAt: string
  staleAfterSeconds: number
  timeZone: string
  selectDescendants?: boolean
  matrixColumns?: number
  maxRecords?: number
  filterScope?: string
  filterFields?: import('@w3d/screen-core').InsightFilterFields
  timeScope?: string
  timeFilter?: 'none' | 'range' | 'cursor'
  qualityFields?: string[]
  selectionMode?: 'entities' | 'records'
  linkScene?: boolean
  sceneRef?: string
  followSelection?: boolean
  selectionFields?: import('./entity-location').EntityLocationFields
}

export interface EntityNode {
  key: string
  label: string
  row: AnalysisRow
  parentKey: string | null
  children?: EntityNode[]
  [key: string]: unknown
}
export interface EventRecord {
  key: string
  time: number
  row: AnalysisRow
}
