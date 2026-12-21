import { addBusinessDays, businessTimestampMs } from '../calendar.js';
import type { BusinessCalendarContext } from '../calendar.js';
import type { BusinessScenario, TaskStatus } from '../types.js';
import { getAlarm, getCameras, getEntities } from './business.js';

export interface BusinessEntity {
    id: string;
    name: string;
    processId: string;
    sourceEntityId?: string;
    targetProcess?: string;
    state: string;
    issue: string;
    metrics: Array<{ id: string; name: string; value: number | null; unit: string; quality: string; time?: string }>;
    [key: string]: unknown;
}

export interface BusinessQuery extends BusinessCalendarContext {
    processId: string;
    scenario: BusinessScenario;
    date: string;
    alarms?: Record<string, Record<string, unknown>>;
    inspections?: Array<{ entityId: string; time: string; result?: string; [key: string]: unknown }>;
}

export interface DatedTask {
    id: string;
    entityId: string;
    processId?: string;
    createdAt: string;
    dueAt: string;
    status: TaskStatus;
    records: Array<{ time: string; status: TaskStatus; [key: string]: unknown }>;
    [key: string]: unknown;
}

export function sampleBusinessEntities(input: BusinessQuery, sampler = { getEntities, getCameras }) {
    const saved = input.alarms ?? {};
    const source: BusinessEntity[] = input.processId === 'yhlcamera'
        ? sampler.getCameras(input.scenario)
        : sampler.getEntities(input.processId, input.scenario, input.date, saved, input.inspections ?? [], input);
    return source.map(entity => {
        const alarm = getAlarm(entity, input.scenario, saved, input.date);
        return { ...entity, alarm, issue: alarm?.signalState === 'recovered' ? '' : entity.issue };
    });
}

export function tasksAtBusinessDate<T extends DatedTask>(
    tasks: ReadonlyArray<T>,
    date: string,
    context: BusinessCalendarContext
): T[] {
    const end = businessTimestampMs(addBusinessDays(date, 1), context.timeZone);
    return tasks.filter(task => businessTimestampMs(task.createdAt, context.timeZone) < end).map(task => {
        if (date === context.today) return task;
        const records = task.records.filter(record => businessTimestampMs(record.time, context.timeZone) < end);
        return { ...task, records, status: records.at(-1)?.status ?? 'pending' };
    });
}

export function sampleBusinessWorkspace(input: BusinessQuery & { tasks: ReadonlyArray<DatedTask>; nowMs: number }, sampler = { getEntities, getCameras }) {
    const tasks = tasksAtBusinessDate(input.tasks, input.date, input);
    const inspections = (input.inspections ?? []).filter(record => record.time.startsWith(input.date));
    const entities = sampleBusinessEntities(input, sampler).map(entity => {
        const id = entity.sourceEntityId || entity.id;
        const activeTasks = tasks.filter(task => (entity.targetProcess ? task.processId === entity.targetProcess : task.entityId === id)
            && task.status !== 'completed');
        return {
            ...entity,
            taskCount: activeTasks.length,
            overdueCount: activeTasks.filter(task => businessTimestampMs(task.dueAt, input.timeZone) < input.nowMs).length,
            inspectionState: inspections.find(record => record.entityId === id)?.result ?? '待检'
        };
    });
    return { entities, tasks, inspections, historical: input.date !== input.today };
}
