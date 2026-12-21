import type { IndustrialSessionSynchronizer, SessionObservation, SessionReceipt, RequestTiming } from '@w3d/industrial'
import type { IndustrialBusinessRuntime, IndustrialSessionCommand, IndustrialSessionState } from '@w3d/contracts/schemas'
import type { SceneProjectSource } from '../source-model'

export interface IndustrialRuntimeHandle {
  config: IndustrialBusinessRuntime
  connect(options: {
    mode: 'remote' | 'sandbox'
    synchronizer?: IndustrialSessionSynchronizer
    command?: (request: RemoteCommand, signal: AbortSignal) => Promise<SessionReceipt>
  }): unknown
  restoreSession(observation: SessionObservation, timing: RequestTiming): boolean
  getSessionSnapshot(): SessionObservation | null
  getStatus(): Record<string, unknown> | null
  command(command: IndustrialSessionCommand): Promise<unknown>
  subscribe(listener: (snapshot: Record<string, unknown>) => void): () => void
}

export interface IndustrialScene {
  getFrameTime(): number
  getRuntimeService(name: string): IndustrialRuntimeHandle | null
}

export interface RemoteCommand {
  sessionId: string
  clientRequestId: string
  expectedVersion: number
  command: IndustrialSessionCommand
}

export interface IndustrialHostTarget {
  standalone?: boolean
  projectId: string
  pageUid: string
  sceneInstanceId: string
  preview: boolean
  serverNowMs?: number
  shareCode?: string
  businessReleaseId?: string
  source: SceneProjectSource | null
  projectData: Record<string, unknown> | null
  retainedSource?: boolean
  savedSourceKey?: string
}

export interface IndustrialHostState {
  phase: 'disabled' | 'waiting' | 'connecting' | 'ready' | 'error'
  mode: 'remote' | 'sandbox' | null
  canWriteBusiness: boolean
  message: string
  sessionId?: string
  businessProjectId?: string
  sessionState?: IndustrialSessionState
  version?: number
  snapshot?: Record<string, unknown> | null
}

export function canonical(value: unknown): string {
  const sort = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sort)
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.entries(item)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, child]) => [key, sort(child)])
      )
    return item
  }
  return JSON.stringify(sort(value))
}

export async function snapshotHash(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export function renderData(scene: Record<string, unknown>) {
  const result = { ...scene }
  delete result.businessRuntime
  return result
}

export function httpStatus(error: unknown): number | undefined {
  return (error as { status?: number; response?: { status?: number } })?.status ?? (error as { response?: { status?: number } })?.response?.status
}

export function errorMessage(error: unknown): string {
  const message = (error as { response?: { data?: { message?: string | string[] } }; message?: string })?.response?.data
    ?.message
  return Array.isArray(message) ? message.join('；') : message || (error as Error)?.message || '业务会话连接失败'
}
