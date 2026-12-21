import type { ActiveAlarm, AlarmHistoryRecord } from './alarms/runtime.js';
import { alarmValueText } from './alarms/values.js';

export interface RuntimeRequestLogInput {
    mode: string; target: string; method: string; status: 'success' | 'error' | 'cancelled'; durationMs: number; summary: string;
}
export interface RuntimeRequestLog extends RuntimeRequestLogInput { id: string; timestamp: number }
export interface RuntimeAlarmLog { id: string; timestamp: number; type: string; level: 'info' | 'warning' | 'error'; ruleId: string; ruleName: string; message: string }

export function createRuntimeDiagnostics() {
    let snapshot: { requests: RuntimeRequestLog[]; alarms: RuntimeAlarmLog[] } = { requests: [], alarms: [] };
    let sequence = 0, disposed = false;
    let historyIds = new Set<string>(), activeCounts = new Map<string, number>();
    const listeners = new Set<() => void>();
    const publish = (next: typeof snapshot) => { snapshot = next; for (const listener of listeners) listener(); };
    const appendAlarm = (alarm: ActiveAlarm, type: string, id: string, timestamp: number) => ({
        id, timestamp, type, level: type.includes('deleted') ? 'warning' as const : 'info' as const,
        ruleId: alarm.ruleId, ruleName: alarm.ruleName,
        message: type === 'updated' ? '告警重复触发，当前值 ' + alarmValueText(alarm.currentValue) : alarm.message || alarm.title
    });
    return {
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        appendRequest(entry: RuntimeRequestLogInput) {
            if (disposed) return;
            publish({ ...snapshot, requests: [{ ...entry, summary: entry.summary.slice(0, 200), id: 'runtime-request-' + ++sequence, timestamp: Date.now() }, ...snapshot.requests].slice(0, 60) });
        },
        adoptAlarms(history: readonly AlarmHistoryRecord[], active: readonly ActiveAlarm[]) {
            if (disposed) return;
            const added = history.filter(alarm => !historyIds.has(alarm.entryId)).map(alarm => appendAlarm(alarm, alarm.status, alarm.entryId, alarm.eventAt));
            for (const alarm of active) {
                const previous = activeCounts.get(alarm.id);
                if (previous !== undefined && alarm.triggerCount > previous) added.unshift(appendAlarm(alarm, 'updated', 'runtime-alarm-update-' + ++sequence, alarm.lastTriggeredAt));
            }
            historyIds = new Set(history.map(alarm => alarm.entryId));
            activeCounts = new Map(active.map(alarm => [alarm.id, alarm.triggerCount]));
            if (added.length) publish({ ...snapshot, alarms: [...added, ...snapshot.alarms].slice(0, 80) });
        },
        clearRequests() { if (!disposed) publish({ ...snapshot, requests: [] }); },
        clearAlarms() { if (!disposed) publish({ ...snapshot, alarms: [] }); },
        dispose() { disposed = true; historyIds.clear(); activeCounts.clear(); publish({ requests: [], alarms: [] }); listeners.clear(); }
    };
}
