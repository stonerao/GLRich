import { getIndustrial as get, postIndustrial as post } from './industrial-transport'
import type {
  IndustrialBusinessRuntime,
  IndustrialCreateSession,
  IndustrialCommandRequest,
  IndustrialSessionState,
  IndustrialCreateTask,
  IndustrialTaskTransition,
  IndustrialAlarmAction,
  IndustrialObservation
} from '@w3d/contracts/schemas'
import type { SceneProjectSource } from '../editors/screen/w3d/source-model'

export interface IndustrialContext {
  businessProjectId: string
  userId: string
  serverNowMs: number
  permission: 'OWNER' | 'EDIT' | 'VIEW' | null
  canWriteBusiness: boolean
}

export interface IndustrialSessionRecord {
  id: string
  businessProjectId: string
  version: number
  state: IndustrialSessionState
  businessRuntime: IndustrialBusinessRuntime
  source: {
    sourceSceneProjectId: string
    sourceRevision: number | null
    sourceReleaseId: string | null
    businessReleaseId: string | null
    sceneHash: string
    renderHash: string
  }
}

export interface IndustrialResponse {
  session: IndustrialSessionRecord
  serverNowMs: number
  facts?: Record<string, unknown>
}

export interface IndustrialSessionSummary {
  id: string; version: number; isOwn: boolean; createdAt: string; updatedAt: string
  businessDate: string; operationsScenario: string; businessScenario: string; generation: number
  configVersion: string; policyVersion: string; canResume: boolean; readonlyReason: string
}
export interface IndustrialSessionHistory {
  session: IndustrialSessionSummary; persistedOnly: true
  tasks: IndustrialTaskRow[]; alarms: IndustrialAlarmRow[]; observations: IndustrialObservationRow[]
  entities: IndustrialEntity[]; cameras: Array<{ id: string; name: string }>
}
export interface IndustrialResumeResponse extends IndustrialResponse {
  sourceView: { projectData: Record<string, unknown>; projectSource: SceneProjectSource; businessReleaseId: string | null; sceneHash: string }
  taskContext?: { origin: IndustrialOrigin; scenario: string; businessDate: string }
}

export function unwrapIndustrial<T>(value: T | { data: T }): T {
  return value && typeof value === 'object' && 'data' in value ? value.data : (value as T)
}

const base = (projectId: string) => `/industrial-business/projects/${encodeURIComponent(projectId)}`

export async function fetchIndustrialContext(projectId: string, signal?: AbortSignal) {
  return unwrapIndustrial(
    await get<IndustrialContext | { data: IndustrialContext }>(`${base(projectId)}/context`, undefined, { signal })
  )
}

export async function createIndustrialSessionApi(
  projectId: string,
  input: IndustrialCreateSession,
  signal?: AbortSignal
) {
  return unwrapIndustrial(
    await post<IndustrialResponse | { data: IndustrialResponse }>(`${base(projectId)}/sessions`, input, undefined, {
      signal
    })
  )
}

export async function readIndustrialSessionApi(projectId: string, sessionId: string, signal?: AbortSignal) {
  return unwrapIndustrial(
    await get<IndustrialResponse | { data: IndustrialResponse }>(
      `${base(projectId)}/sessions/${encodeURIComponent(sessionId)}`,
      undefined,
      { signal }
    )
  )
}

export async function fetchIndustrialSessions(projectId: string, signal?: AbortSignal) {
  return unwrapIndustrial(await get<{ businessProjectId: string; sessions: IndustrialSessionSummary[] }>(`${base(projectId)}/sessions`, undefined, { signal }))
}

export async function fetchIndustrialSessionHistory(projectId: string, sessionId: string, signal?: AbortSignal, query?: { recordLimit: number }) {
  return unwrapIndustrial(await get<IndustrialSessionHistory>(`${base(projectId)}/sessions/${encodeURIComponent(sessionId)}/history`, query, { signal }))
}

export async function resumeIndustrialSessionApi(projectId: string, sessionId: string, taskId?: string, signal?: AbortSignal) {
  return unwrapIndustrial(await post<IndustrialResumeResponse>(`${base(projectId)}/sessions/${encodeURIComponent(sessionId)}/resume`, taskId ? { taskId } : {}, undefined, { signal }))
}

export async function commandIndustrialSessionApi(
  projectId: string,
  sessionId: string,
  input: IndustrialCommandRequest,
  signal?: AbortSignal
) {
  return unwrapIndustrial(
    await post<IndustrialResponse | { data: IndustrialResponse }>(
      `${base(projectId)}/sessions/${encodeURIComponent(sessionId)}/commands`,
      input,
      undefined,
      { signal }
    )
  )
}

export interface PublishedIndustrialPage {
  projectId: string
  pageUid: string
  releaseId: string
  publishedContentJson: string
}

export async function fetchPublishedIndustrialPage(shareCode: string, pageUid: string, signal?: AbortSignal) {
  return unwrapIndustrial(
    await get<PublishedIndustrialPage | { data: PublishedIndustrialPage }>(
      `/public/share/${encodeURIComponent(shareCode)}/page/${encodeURIComponent(pageUid)}`,
      undefined,
      { signal }
    )
  )
}

export type IndustrialOrigin = 'operations' | 'business'
export type IndustrialActionRef = 'task.create' | 'task.advance' | 'task.return' | 'alarm.acknowledge' | 'alarm.process' | 'alarm.recover' | 'alarm.complete' | 'observation.create'
export interface IndustrialEntity {
  origin: IndustrialOrigin
  ref: string
  entityId: string
  taskEntityRef?: string
  taskEntityId?: string
  name: string
  availableActions: IndustrialActionRef[]
  actionReasons: Record<string, string>
}
export interface IndustrialTaskRow {
  entityName?: string
  inspectionRecordId?: string
  inspectionContext?: {
    entityId: string; inspectorId?: string; operator?: string; routeId?: string; routeName?: string
    missionTime?: number; position?: number[]; waypoint?: string; time: string; result?: string; note?: string
    cameraRef?: string | null; cameraContext?: { id: string; name: string; position?: number[] }
    generation?: number; scenario?: string; configVersion?: string; policyVersion?: string
  }
  id: string; entityId: string; sourceRef: string; origin: IndustrialOrigin; originSessionId: string
  processId?: string; createdAt: string; updatedAt: string
  title: string; owner: string; dueAt: string; note: string
  status: 'pending' | 'processing' | 'review' | 'completed'
  scenario: string; businessDate: string; version: number
  availableActions: Array<'advance' | 'return'>; readonlyReason: string | null
  records: Array<{ id: string; time: string; action: string; status: string; note: string; userId: string }>
  recordTotal?: number
  recordsPaged?: boolean
}
export interface IndustrialTaskRecordPage {
  items: IndustrialTaskRow['records']
  total: number
  hasMore: boolean
  nextBefore: string | null
  snapshotVersion: number
  taskVersion: number
  businessDate: string
}

export interface IndustrialTaskPageQuery {
  view: 'current' | 'history'
  origin: IndustrialOrigin | 'all'
  status: IndustrialTaskRow['status'] | 'all'
  search: string
  limit?: number
  after?: string
  focusTaskId?: string
}
export interface IndustrialTaskPage {
  tasks: IndustrialTaskRow[]
  focusedTask: IndustrialTaskRow | null
  total: number
  hasMore: boolean
  nextAfter: string | null
  snapshotVersion: number
  businessDate: string
  serverNowMs: number
  historySession?: IndustrialSessionSummary
}

export async function fetchIndustrialTaskPage(projectId: string, sessionId: string, query: IndustrialTaskPageQuery, signal?: AbortSignal) {
  return unwrapIndustrial(await get<IndustrialTaskPage>(`${base(projectId)}/sessions/${encodeURIComponent(sessionId)}/tasks`, query, { signal }))
}

export async function fetchIndustrialTaskRecords(projectId: string, sessionId: string, taskId: string, query: { before?: string; limit?: number; view: 'current' | 'history'; taskVersion?: number }, signal?: AbortSignal) {
  return unwrapIndustrial(await get<IndustrialTaskRecordPage>(`${base(projectId)}/sessions/${encodeURIComponent(sessionId)}/tasks/${encodeURIComponent(taskId)}/records`, query, { signal }))
}
export interface IndustrialAlarmRow {
  id: string; entityId: string; message?: string; title?: string; name?: string
  signalState: 'active' | 'recovered'; handlingState: 'pending' | 'acknowledged' | 'processing' | 'completed'
  availableActions: IndustrialActionRef[]; actionReasons: Record<string, string>
  records?: Array<{ action: string; time: string; userId: string }>
}
export interface IndustrialObservationRow {
  id: string; entityId: string; sourceRef: string; origin: IndustrialOrigin
  time: string; result: string; note: string; cameraRef: string | null; userId: string
  inspectorId?: string; routeId?: string; position?: number[]; missionTime?: number; waypoint?: string; operator?: string
  cameraContext?: { id: string; name: string; position?: number[] }
}
export type IndustrialMutation =
  | { actionRef: 'task.create'; input: IndustrialCreateTask }
  | { actionRef: 'task.advance' | 'task.return'; taskId: string; input: Omit<IndustrialTaskTransition, 'action'> }
  | { actionRef: 'alarm.acknowledge' | 'alarm.process' | 'alarm.recover' | 'alarm.complete'; input: Omit<IndustrialAlarmAction, 'action'> }
  | { actionRef: 'observation.create'; input: IndustrialObservation }

export async function fetchIndustrialTasks(projectId: string, sessionId: string, signal?: AbortSignal, query?: { recordLimit: number }) {
  return unwrapIndustrial(await get<IndustrialResponse & { tasks: IndustrialTaskRow[]; entities: IndustrialEntity[] }>(`${base(projectId)}/tasks`, { sessionId, ...query }, { signal }))
}
export async function fetchIndustrialAlarms(projectId: string, sessionId: string, signal?: AbortSignal) {
  return unwrapIndustrial(await get<IndustrialResponse & { alarms: IndustrialAlarmRow[] }>(`${base(projectId)}/alarms`, { sessionId }, { signal }))
}
export async function fetchIndustrialObservations(projectId: string, sessionId: string, signal?: AbortSignal) {
  return unwrapIndustrial(await get<IndustrialResponse & { observations: IndustrialObservationRow[]; entities: IndustrialEntity[]; cameras: Array<{ id: string; name: string }> }>(`${base(projectId)}/observations`, { sessionId }, { signal }))
}
export async function executeIndustrialAction(projectId: string, request: IndustrialMutation) {
  let path: string, body: unknown
  switch (request.actionRef) {
    case 'task.create': path = '/tasks'; body = request.input; break
    case 'task.advance': case 'task.return': path = `/tasks/${encodeURIComponent(request.taskId)}/transitions`; body = { ...request.input, action: request.actionRef === 'task.advance' ? 'advance' : 'return' }; break
    case 'alarm.acknowledge': case 'alarm.process': case 'alarm.recover': case 'alarm.complete': path = '/alarms/actions'; body = { ...request.input, action: request.actionRef.slice(6) }; break
    case 'observation.create': path = '/observations'; body = request.input; break
    default: throw new Error('不支持的业务操作')
  }
  return unwrapIndustrial(await post<IndustrialResponse & { task?: IndustrialTaskRow; alarm?: IndustrialAlarmRow; observation?: IndustrialObservationRow }>(`${base(projectId)}${path}`, body))
}
