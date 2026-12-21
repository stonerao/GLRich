import type { InsightTheme } from '../../charts/analysis/types'
import type {
  IndustrialActionRef,
  IndustrialEntity,
  IndustrialTaskRow,
  IndustrialAlarmRow,
  IndustrialObservationRow,
  IndustrialOrigin
} from '../../../../api/industrial'

export type IndustrialPanelKind = 'TaskWorkbench' | 'BusinessActionPanel'
export interface IndustrialPanelOption {
  heading: string
  themePreset: InsightTheme
  density: 'compact' | 'standard' | 'comfortable'
  dataMode: 'pending' | 'sample' | 'bound'
  sceneRef: string
  interactionScope: string
  origin: IndustrialOrigin
  followSelection: boolean
  allowedActionRefs: IndustrialActionRef[]
  currentTask: string | null
  currentEntity: string | null
}
export const actionLabels: Record<IndustrialActionRef, string> = {
  'task.create': '创建任务',
  'task.advance': '推进任务',
  'task.return': '退回处理',
  'alarm.acknowledge': '确认异常',
  'alarm.process': '受理异常',
  'alarm.recover': '模拟恢复信号',
  'alarm.complete': '完成异常',
  'observation.create': '保存巡视记录'
}
export const taskStatusLabels: Record<string, string> = {
  pending: '待处理',
  processing: '处理中',
  review: '待复核',
  completed: '已完成'
}
export const originLabels: Record<IndustrialOrigin, string> = { operations: '运行', business: '工序' }
export const advanceLabel = (status: string) =>
  ({ pending: '开始处理', processing: '提交复核', review: '完成复核' })[status] || '已完成'
export function panelOption(kind: IndustrialPanelKind): IndustrialPanelOption {
  return {
    heading: kind === 'TaskWorkbench' ? '任务工作台' : '异常与巡视',
    themePreset: 'industrial-dark',
    density: 'standard',
    dataMode: 'pending',
    sceneRef: '',
    interactionScope: '',
    origin: 'operations',
    followSelection: true,
    allowedActionRefs: (Object.keys(actionLabels) as IndustrialActionRef[]).filter(ref =>
      kind === 'TaskWorkbench' ? ref.startsWith('task.') : !ref.startsWith('task.')
    ),
    currentTask: null,
    currentEntity: null
  }
}
export function samplePanel() {
  const entities: IndustrialEntity[] = [
    {
      origin: 'operations',
      ref: 'sample-device',
      entityId: 'sample-device',
      name: '示例循环泵',
      availableActions: [],
      actionReasons: {}
    },
    {
      origin: 'business',
      ref: 'sample-process',
      entityId: 'sample-process',
      name: '示例溶出工序',
      availableActions: [],
      actionReasons: {}
    }
  ]
  const tasks: IndustrialTaskRow[] = ['pending', 'processing', 'review', 'completed'].map((status, index) => ({
    id: `sample-task-${index}`,
    entityId: 'sample-device',
    sourceRef: 'sample-device',
    origin: 'operations',
    originSessionId: 'sample',
    title: ['循环泵状态复查', '管线巡视', '设备检修复核', '安全检查'][index],
    owner: '示例值班员',
    createdAt: '2026-10-26T08:00:00+08:00',
    updatedAt: '2026-10-26T08:00:00+08:00',
    dueAt: '2026-10-26T10:00:00+08:00',
    note: '仅用于展示任务流程，不代表真实业务记录。',
    status: status as IndustrialTaskRow['status'],
    scenario: 'normal',
    businessDate: '2026-10-26',
    version: 1,
    availableActions: [],
    readonlyReason: '示例数据只读',
    records: [
      {
        id: `sample-event-${index}`,
        time: '2026-10-26T08:00:00+08:00',
        action: 'create',
        status,
        note: '示例任务记录',
        userId: '示例值班员'
      }
    ]
  }))
  const alarms: IndustrialAlarmRow[] = [
    {
      id: 'sample-alarm',
      entityId: 'sample-process',
      message: '示例压力偏差',
      signalState: 'recovered',
      handlingState: 'processing',
      availableActions: [],
      actionReasons: {},
      records: [{ action: 'recover', time: '2026-10-26 08:40', userId: '示例值班员' }]
    }
  ]
  const observations: IndustrialObservationRow[] = [
    {
      id: 'sample-observation',
      entityId: 'sample-device',
      sourceRef: 'sample-device',
      origin: 'operations',
      time: '2026-10-26 08:20',
      result: '待人工确认',
      note: '示例巡视记录，等待现场确认。',
      cameraRef: null,
      userId: '示例值班员'
    }
  ]
  return { tasks, alarms, observations, entities, cameras: [] as Array<{ id: string; name: string }> }
}

export function selectEntity(
  entities: IndustrialEntity[],
  origin: IndustrialOrigin,
  values: unknown[]
): IndustrialEntity | null {
  if (values.length !== 1) return null
  const matches = entities.filter(
    entity => entity.origin === origin && (entity.ref === values[0] || entity.entityId === values[0])
  )
  const exact = matches.filter(entity => entity.ref === values[0])
  if (exact.length > 1) return null
  return exact[0] || (matches.length === 1 ? matches[0] : null)
}
