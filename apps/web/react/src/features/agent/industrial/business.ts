import { fetchIndustrialTasks, fetchIndustrialAlarms, fetchIndustrialObservations, commandIndustrialSessionApi, type IndustrialEntity, type IndustrialMutation, type IndustrialResponse } from '../../../api/industrial'
import { IndustrialRequestQueue } from '../../../editors/screen/industrial/business/requests'
import type { IndustrialHost } from '../../../editors/screen/w3d/industrial/host'
import { sha256Text } from '@w3d/agent-react/core/hash'
import type { IndustrialObject } from './objects'
import { uniqueReference } from './objects'
import { requireUserValues, type IndustrialRunContext } from './run'

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)])
  )
  return value
}

async function committedReceipt(result: IndustrialResponse, context: IndustrialRunContext, refreshError: string | null) {
  const resultHash = await sha256Text(JSON.stringify(canonical(result)))
  const { session, ...details } = result
  return {
    applied: true, clientRequestId: context.callId, resultHash,
    result: { ...details, session: { id: session.id, businessProjectId: session.businessProjectId, version: session.version } },
    stoppedAfterCommit: context.signal.aborted, refreshError
  }
}

function businessEntity(items: IndustrialEntity[], origin: IndustrialEntity['origin'], reference: string, label: string) {
    const entries = items.filter(item => item.origin === origin);
    const exact = entries.filter(item => item.ref === reference);
    return uniqueReference(exact.length ? exact : entries, reference,
        item => exact.length ? [item.ref] : [item.entityId], label);
}

export async function executeIndustrialBusiness(
  host: IndustrialHost, action: string, params: Record<string, any>, selected: IndustrialObject | null,
  context: IndustrialRunContext, cameraRef?: string
) {
  context.signal.throwIfAborted()
  await host.refresh()
  context.signal.throwIfAborted()
  const state = host.getStatus()
  if (state.phase !== 'ready' || state.mode !== 'remote' || !state.canWriteBusiness || !state.businessProjectId || !state.sessionId) throw new Error('当前会话没有正式业务写权限')
  const { businessProjectId, sessionId } = state
  const queue = new IndustrialRequestQueue(businessProjectId, sessionId, `agent:${context.callId}`)
  const meta = { sessionId, expectedVersion: state.version!, clientRequestId: context.callId }
  if (action === 'recover_signal' && selected?.source === 'operations') {
    const result = await commandIndustrialSessionApi(businessProjectId, sessionId, {
      expectedVersion: state.version!, clientRequestId: context.callId,
      command: { type: 'operations.recover', id: selected.nativeId }
    })
    const refreshError = await host.refresh().then(() => null, error => (error as Error).message)
    return committedReceipt(result, context, refreshError)
  }
  let mutation: IndustrialMutation
  if (action === 'advance_task') {
    requireUserValues(context, params, ['note'])
    const result = await fetchIndustrialTasks(businessProjectId, sessionId, context.signal)
    const task = uniqueReference(result.tasks, params.taskRef, item => [item.id, item.title], '任务')
    const transition = params.action || 'advance'
    if (!task.availableActions.includes(transition)) throw new Error(task.readonlyReason || '当前任务不可执行该动作')
    mutation = { actionRef: transition === 'return' ? 'task.return' : 'task.advance', taskId: task.id, input: { ...meta, note: params.note } }
  } else {
    if (!selected || !['operations', 'business'].includes(selected.source)) throw new Error('请先选择可信的运行或工序业务对象')
    const origin = selected.source as 'operations' | 'business'
    if (action === 'create_task') {
      requireUserValues(context, params, ['title', 'owner', 'dueAt', 'note'])
      const result = await fetchIndustrialTasks(businessProjectId, sessionId, context.signal)
      const inspectorRef = origin === 'operations' && ['drone', 'robot'].includes(selected.kind) ? selected.nativeId : undefined
      let entityRef = selected.nativeId
      let inspectionRecordRef: string | undefined
      if (params.inspectionRecordRef) {
        if (!inspectorRef) throw new Error('从巡视记录派单须选择该记录对应的巡视设备')
        const observations = await fetchIndustrialObservations(businessProjectId, sessionId, context.signal)
        const observation = uniqueReference(observations.observations, params.inspectionRecordRef,
          item => [item.id, `${item.time} ${item.result}`], '已保存巡视记录')
        if (observation.origin !== 'operations' || observation.inspectorId !== inspectorRef) throw new Error('巡视记录与所选设备不一致')
        entityRef = observation.entityId
        inspectionRecordRef = observation.id
      }
      const entity = businessEntity(result.entities, origin, entityRef, '业务来源对象')
      if (!entity.availableActions.includes('task.create')) throw new Error(entity.actionReasons['task.create'] || '当前来源不可新建任务')
      if (cameraRef && !inspectionRecordRef) {
        const observationContext = await fetchIndustrialObservations(businessProjectId, sessionId, context.signal)
        if (!observationContext.cameras.some(item => item.id === cameraRef)) throw new Error('任务摄像头上下文已失效')
      }
      mutation = { actionRef: 'task.create', input: { ...meta, origin, entityRef: entity.ref,
        ...(inspectorRef ? { inspectorRef } : {}), ...(inspectionRecordRef ? { inspectionRecordRef } : {}),
        ...(cameraRef && !inspectionRecordRef ? { cameraRef } : {}),
        draft: { title: params.title, owner: params.owner, dueAt: params.dueAt, note: params.note } } }
    } else if (action === 'save_inspection_record') {
      requireUserValues(context, params, ['result', 'note'])
      if (origin === 'operations' && !['drone', 'robot'].includes(selected.kind)) throw new Error('请先选择巡视设备，运行巡视记录不能替换成普通观察记录')
      const result = await fetchIndustrialObservations(businessProjectId, sessionId, context.signal)
      const entity = businessEntity(result.entities, origin, selected.nativeId, '巡视对象')
      if (!entity.availableActions.includes('observation.create')) throw new Error(entity.actionReasons['observation.create'] || '当前来源不可记录巡视结果')
      if (cameraRef && !result.cameras.some(item => item.id === cameraRef)) throw new Error('摄像头上下文已失效')
      mutation = { actionRef: 'observation.create', input: { ...meta, origin, entityRef: entity.ref, result: params.result, note: params.note, ...(origin === 'operations' ? { inspectorRef: selected.nativeId } : {}), ...(cameraRef ? { cameraRef } : {}) } }
    } else {
      if (origin !== 'business') throw new Error('工序异常动作不能用于运行对象')
      const result = await fetchIndustrialAlarms(businessProjectId, sessionId, context.signal)
      const canonical = selected.data?.sourceEntityId || selected.nativeId
      const alarm = uniqueReference(result.alarms, canonical, item => [item.entityId], '工序异常')
      const actionRef = `alarm.${action === 'recover_signal' ? 'recover' : params.action}` as 'alarm.acknowledge' | 'alarm.process' | 'alarm.recover' | 'alarm.complete'
      if (!alarm.availableActions.includes(actionRef)) throw new Error(alarm.actionReasons[actionRef] || '异常当前不可执行该动作')
      mutation = { actionRef, input: { ...meta, entityRef: alarm.entityId } }
    }
  }
  context.signal.throwIfAborted()
  const latest = host.getStatus()
  if (latest.sessionId !== sessionId || latest.businessProjectId !== businessProjectId || !latest.canWriteBusiness) throw new Error('业务来源已切换，请重新确认')
  // 同一租约重试沿用已保存请求；取消不能回滚服务端已经完成的事务。
  const result = await queue.send(queue.pending || mutation)
  const refreshError = await host.refresh().then(() => null, error => (error as Error).message)
  return committedReceipt(result, context, refreshError)
}
