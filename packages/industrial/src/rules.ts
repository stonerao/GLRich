import { reject } from './errors.js';
import { assertOperationsWritable } from './session.js';
import type { AlarmAction, AlarmState, BusinessWriteContext, IndustrialTask, TaskIdentity, TaskOrigin, TaskStatus } from './types.js';

export const TASK_STATUSES = ['pending', 'processing', 'review', 'completed'] as const;

export function assertBusinessWriteAllowed(context: BusinessWriteContext, origin: TaskOrigin): void {
    if (context.entryDomain === 'business' && context.session.businessDate !== context.today) {
        reject('BUSINESS_HISTORY_READONLY', '历史业务只读，请切回当日业务');
    }
    if (context.entryDomain === 'operations' || origin === 'operations') assertOperationsWritable(context.session);
}

export function assertTaskContext(task: TaskIdentity, context: BusinessWriteContext): void {
    const session = context.session;
    if (task.businessProjectId !== session.businessProjectId || task.originSessionId !== session.sessionId) {
        reject('TASK_SESSION_MISMATCH', '请恢复任务所属的业务会话');
    }
    if (task.configVersion !== session.configVersion || task.policyVersion !== session.policyVersion) {
        reject('TASK_CONFIG_MISMATCH', '请恢复任务创建时的业务配置和规则版本');
    }
    const sourceScenario = task.origin === 'operations' ? session.operationsScenario : session.businessScenario;
    if (task.scenario !== sourceScenario) {
        reject('TASK_SCENARIO_MISMATCH', '请切回任务所属的来源情景');
    }
    if (task.generation > session.generation) reject('TASK_GENERATION_MISMATCH', '任务所属的运行代次尚不可用');
}

export function linkedBusinessAlarmId(alarm: AlarmState | undefined): string | undefined {
    return alarm && alarm.handlingState !== 'completed' ? alarm.id : undefined;
}

export function assertTaskCreateAllowed(
    candidate: TaskIdentity,
    existingTasks: ReadonlyArray<IndustrialTask>,
    context: BusinessWriteContext
): void {
    assertBusinessWriteAllowed(context, candidate.origin);
    assertTaskContext(candidate, context);
    const sameDomain = existingTasks.filter(task => task.businessProjectId === candidate.businessProjectId
        && task.originSessionId === candidate.originSessionId && task.status !== 'completed');
    if (candidate.origin === 'operations' && sameDomain.some(task => task.entityId === candidate.entityId)) {
        reject('TASK_ALREADY_OPEN', '该对象已有未完成任务，请在处理记录中继续');
    }
    if (candidate.origin === 'business' && candidate.alarmId && sameDomain.some(task => task.alarmId === candidate.alarmId)) {
        reject('ALARM_TASK_ALREADY_OPEN', '此异常已有未完成任务，请在处理记录中继续');
    }
}

export function assertTaskTransitionAllowed(
    task: IndustrialTask,
    action: 'advance' | 'return',
    note: string,
    context: BusinessWriteContext,
    currentOperationsIssue?: string
): TaskStatus {
    assertBusinessWriteAllowed(context, task.origin);
    assertTaskContext(task, context);
    if (!note.trim()) reject('TASK_NOTE_REQUIRED', '请填写处理说明');
    if (task.status === 'completed') reject('TASK_COMPLETED', '任务已经完成');
    if (action === 'return') {
        if (task.status !== 'review') reject('TASK_NOT_IN_REVIEW', '只能退回复核中的任务');
        return 'processing';
    }
    if (task.origin === 'operations' && task.status === 'review') {
        if (currentOperationsIssue === undefined) reject('TASK_FACTS_UNAVAILABLE', '缺少来源会话当前代次的运行事实');
        if (currentOperationsIssue) reject('SIGNAL_STILL_ACTIVE', '异常信号尚未恢复，请先恢复信号后再完成复核');
    }
    return TASK_STATUSES[TASK_STATUSES.indexOf(task.status) + 1];
}

export function assertAlarmActionAllowed(
    alarm: AlarmState,
    action: AlarmAction,
    tasks: ReadonlyArray<IndustrialTask>,
    context: BusinessWriteContext
): void {
    assertBusinessWriteAllowed(context, 'business');
    if (alarm.businessProjectId !== context.session.businessProjectId || alarm.originSessionId !== context.session.sessionId) {
        reject('ALARM_SESSION_MISMATCH', '异常不属于当前业务会话');
    }
    if (action === 'acknowledge' && alarm.handlingState !== 'pending') reject('ALARM_ALREADY_ACKNOWLEDGED', '异常已确认');
    if (action === 'process' && alarm.handlingState === 'completed') reject('ALARM_COMPLETED', '异常处理已经完成');
    if (action === 'complete') {
        if (alarm.signalState !== 'recovered') reject('SIGNAL_STILL_ACTIVE', '信号仍激活，请先恢复信号再完成复核');
        if (tasks.some(task => task.businessProjectId === alarm.businessProjectId && task.originSessionId === alarm.originSessionId
            && task.alarmId === alarm.id && task.status !== 'completed')) {
            reject('ALARM_TASKS_INCOMPLETE', '关联任务尚未完成，请先完成任务复核');
        }
    }
}
