import { fetchIndustrialTasks, fetchIndustrialAlarms, fetchIndustrialObservations } from '../../../../api/industrial';
import type { IndustrialHostState } from '../../w3d/industrial/model';
export async function loadWorkspaceFacts(context: IndustrialHostState, signal: AbortSignal) {
    if (!context.businessProjectId || !context.sessionId)
        throw new Error('缺少正式业务会话');
    const [tasks, alarms, observations] = await Promise.all([
        fetchIndustrialTasks(context.businessProjectId, context.sessionId, signal),
        fetchIndustrialAlarms(context.businessProjectId, context.sessionId, signal),
        fetchIndustrialObservations(context.businessProjectId, context.sessionId, signal)
    ]);
    signal.throwIfAborted();
    if ([tasks, alarms, observations].some(result => result.session.id !== context.sessionId || result.session.version !== context.version || result.session.businessProjectId !== context.businessProjectId))
        throw new Error('任务、异常和巡视版本尚未同步，正在重试');
    return { sessionId: context.sessionId, version: tasks.session.version, tasks: tasks.tasks, alarms: alarms.alarms, inspections: observations.observations };
}
