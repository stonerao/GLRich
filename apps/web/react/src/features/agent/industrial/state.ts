import type { IndustrialHostState } from '../../../editors/screen/w3d/industrial/model'
import type { IndustrialWorkbench } from '../../../editors/screen/industrial/workspace/registry'

// 为 accepted/action 外层和 HTTP 回执保留空间；不改变服务端 32KB 上限。
export const INDUSTRIAL_READ_BUDGET = 24 * 1024
export const industrialReadBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength

export function boundedIndustrialRead<T>(value: T, label: string): T {
  if (industrialReadBytes(value) > INDUSTRIAL_READ_BUDGET) throw new Error(`${label}超过单条状态回执预算，请缩小查询或在界面查看分项详情；未返回截断数据。`)
  return value
}

const pick = (value: Record<string, any> | null | undefined, keys: readonly string[]) => Object.fromEntries(
  keys.filter(key => value?.[key] !== undefined).map(key => [key, value![key]])
)
const clock = (value: unknown) => value && typeof value === 'object' ? pick(value as Record<string, any>, ['anchorSeconds', 'anchorTimeMs', 'durationSeconds', 'rate', 'playing', 'replay', 'seconds']) : null

export function industrialSessionState(status: IndustrialHostState | undefined) {
  if (!status) return null
  const state = status.sessionState, snapshot = status.snapshot
  return {
    ...pick(status, ['phase', 'mode', 'canWriteBusiness', 'message', 'sessionId', 'businessProjectId', 'version']),
    state: state ? {
      ...pick(state, ['configVersion', 'policyVersion', 'generation', 'operationsScenario', 'businessScenario', 'businessDate', 'mode']),
      operations: clock(state.operations), production: clock(state.production), operationsResume: clock(state.operationsResume),
      eventCounts: { recoveryNormal: state.recovery.normal.length, recoveryIncident: state.recovery.incident.length, inspectionCommands: state.inspectionCommands.length }
    } : null,
    observation: snapshot ? {
      ...pick(snapshot, ['sessionId', 'version', 'mode', 'sessionMode', 'operationsScenario', 'businessScenario', 'businessDate', 'generation', 'uncertaintyMs']),
      operations: clock(snapshot.operations), production: clock(snapshot.production)
    } : null
  }
}

export function industrialReadinessState(snapshot: Record<string, any>) {
  return {
    ...pick(snapshot, ['schemaVersion', 'generation', 'state', 'phase', 'renderReady', 'businessReady', 'error']),
    stages: pick(snapshot.stages, ['instances', 'resources', 'bindings', 'compile', 'frame']),
    business: pick(snapshot.business, ['state', 'mode', 'canWriteBusiness', 'message']),
    components: snapshot.components.map((item: Record<string, any>) => pick(item, ['ref', 'type', 'mounted', 'resources', 'bindings', 'error', 'message']))
  }
}

export function industrialWorkbenchState(workbench: IndustrialWorkbench) {
  const state = workbench.getState()
  return {
    id: workbench.id, workspace: workbench.workspace, process: workbench.process, ready: workbench.ready(), active: state.active, default: state.default,
    // 非活动工作台仍返回唯一引用和就绪条件，当前状态只取活动提供者一次。
    ...(state.active ? { state: {
      ...pick(state, ['workspace', 'process', 'feature', 'date', 'selectedId', 'selectedOrigin', 'productionRef', 'trackerRef', 'patrolRef', 'cameraRef', 'days', 'dashboardMetricRef', 'dashboardDays', 'busy', 'pending', 'error', 'dialog', 'cadActive', 'sceneOnly']),
      panels: { ...state.panels }, trend: state.trend ? pick(state.trend, ['name', 'unit', 'domain', 'axisType', 'dayChange']) : null,
      tour: pick(state.tour, ['enabled', 'kind', 'index']), favoriteCount: state.favorites?.length || 0,
      features: (state.features || []).map((item: Record<string, any>) => pick(item, ['id', 'name', 'effect'])),
      processes: (state.processes || []).map((item: Record<string, any>) => pick(item, ['ref', 'name', 'shortName']))
    } } : {})
  }
}
