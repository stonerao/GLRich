import type { VariableRuntime } from '@w3d/variables';
import { alarmNestedValue, alarmTemplate, alarmValueText, compareAlarmValues, hasAlarmThreshold, readAlarmRules, type AlarmRule } from './values.js';
import type { AlarmSourceProvider, AlarmSourceSample } from '../data/alarms.js';
import { readAlarmActions, type AlarmAction } from '../../core/alarms.js';

export type AlarmStatus = 'idle' | 'active' | 'pending-trigger' | 'pending-recover' | 'disabled' | 'muted' | 'evaluation-paused' | 'missing-variable' | 'missing-threshold' | Exclude<AlarmSourceSample['status'], 'ready'>;
export interface ActiveAlarm { id: string; ruleId: string; ruleName: string; variableName?: string; severity: string; title: string; message: string; currentValue: unknown; filterValue: unknown; triggerCount: number; triggeredAt: number; lastTriggeredAt: number; acknowledgedAt: number | null; actionsSnapshot: AlarmAction[]; targetComponentId: string; conditionSummary?: string }
export interface AlarmHistoryRecord extends ActiveAlarm { entryId: string; status: string; eventAt: number }
export interface AlarmLedgerSnapshot { history: AlarmHistoryRecord[] }
export interface AlarmRuleState { id: string; name: string; sourceMode: string; status: AlarmStatus; deadline: number | null; currentValue: unknown; error?: string }
export interface AlarmSnapshot { rules: AlarmRuleState[]; activeAlarms: ActiveAlarm[] }
interface State { rule: AlarmRule; signature: string; previous: { value: unknown; filter: unknown }; trigger: number | null; recover: number | null; active: ActiveAlarm | null }
export function createAlarmRuntime(variables: VariableRuntime, clock: () => number = Date.now, sources?: AlarmSourceProvider, options: { autoEnabled?: boolean; onAutoChange?(enabled: boolean): void } = {}) {
    const states = new Map<string, State>(), listeners = new Set<() => void>();
    let snapshot: AlarmSnapshot = { rules: [], activeAlarms: [] }, timer: ReturnType<typeof setTimeout> | undefined, disposed = false, sequence = 0;
    let ledger: AlarmLedgerSnapshot = { history: [] }, historySequence = 0, autoEnabled = options.autoEnabled !== false;
    const record = (alarm: ActiveAlarm, status: string) => { ledger = { history: [{ ...structuredClone(alarm), entryId: 'alarm-history-' + ++historySequence, status, eventAt: clock() }, ...ledger.history].slice(0, 100) }; };
    const resolve = (state: State, reason: string) => { if (state.active) record(state.active, reason); state.active = null; state.trigger = null; state.recover = null; };
    const sample = (rule: AlarmRule) => { const payload = rule.sourceMode === 'variable' ? rule.variableName ? variables.getValue({ scope: 'project', name: rule.variableName }) : undefined : sources?.read(rule).payload; return { value: alarmNestedValue(payload, rule.sourcePath), filter: alarmNestedValue(payload, rule.filter.path) }; };
    const clearTimer = () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; };
    const schedule = () => { clearTimer(); const deadlines = snapshot.rules.flatMap(rule => rule.deadline === null ? [] : [rule.deadline]); if (deadlines.length) timer = setTimeout(evaluate, Math.min(2147483647, Math.max(1, Math.min(...deadlines) - clock()))); };
    const signature = (value: AlarmSnapshot) => JSON.stringify({ rules: value.rules.map(rule => ({ ...rule, currentValue: alarmValueText(rule.currentValue) })), activeAlarms: value.activeAlarms.map(alarm => ({ ...alarm, currentValue: alarmValueText(alarm.currentValue), filterValue: alarmValueText(alarm.filterValue) })) });
    const activate = (state: State, current: { value: unknown; filter: unknown }) => {
        const rule = state.rule, now = clock(), prior = state.active, actionsSnapshot = readAlarmActions(rule);
        state.trigger = null; state.recover = null;
        state.active = { id: prior?.id || 'runtime-alarm-' + ++sequence, ruleId: rule.id, ruleName: rule.name, severity: rule.severity, title: alarmTemplate(rule.titleTemplate, rule, current.value), message: alarmTemplate(rule.messageTemplate, rule, current.value), conditionSummary: `${({ variable: '工程变量', 'public-source': '公共接口', 'data-source': '数据接入', websocket: '组件 WebSocket' } as Record<string, string>)[rule.sourceMode] || rule.sourceMode} · ${rule.variableName || rule.sourceId || ''}${rule.sourcePath ? ' · ' + rule.sourcePath : ''} ${rule.operator} ${rule.operator === 'changed' ? '' : alarmValueText(rule.threshold)}${rule.filter.enabled ? ' · 过滤 ' + (rule.filter.path || '根数据') + ' ' + rule.filter.operator + ' ' + alarmValueText(rule.filter.threshold) : ''}`, currentValue: structuredClone(current.value), filterValue: structuredClone(current.filter), triggerCount: (prior?.triggerCount || 0) + 1, triggeredAt: prior?.triggeredAt ?? now, lastTriggeredAt: now, acknowledgedAt: prior?.acknowledgedAt ?? null, actionsSnapshot, targetComponentId: String(actionsSnapshot.find(action => action.componentId)?.componentId || rule.targetComponentId || '') };
        state.active.variableName = rule.variableName;
        if (!prior) record(state.active, 'triggered');
    };
    function evaluate() {
        if (disposed) return; clearTimer(); const now = clock(), rules: AlarmRuleState[] = [];
        for (const state of states.values()) {
            const rule = state.rule, remote = rule.sourceMode === 'variable' ? null : sources?.read(rule), current = sample(rule); let status: AlarmStatus = 'idle', deadline: number | null = null;
            if (!autoEnabled) { rules.push({ id: rule.id, name: rule.name, sourceMode: rule.sourceMode, status: state.active ? 'active' : !rule.enabled ? 'disabled' : rule.muted ? 'muted' : 'evaluation-paused', deadline: null, currentValue: structuredClone(state.active?.currentValue) }); continue; }
            if (!rule.enabled) status = 'disabled'; else if (rule.muted) status = 'muted'; else if (rule.sourceMode !== 'variable' && remote?.status !== 'ready') status = remote?.status || 'unsupported-source'; else if (rule.sourceMode === 'variable' && (!rule.variableName || !variables.get({ scope: 'project', name: rule.variableName }))) status = 'missing-variable'; else if (!hasAlarmThreshold(rule.operator, rule.threshold) || rule.filter.enabled && !hasAlarmThreshold(rule.filter.operator, rule.filter.threshold)) status = 'missing-threshold';
            if (status !== 'idle') { if (!['source-loading', 'source-waiting', 'source-error'].includes(status)) resolve(state, status === 'muted' ? 'suppressed' : status); }
            else {
                const matched = (!rule.filter.enabled || compareAlarmValues(current.filter, rule.filter.operator, rule.filter.threshold, state.previous.filter)) && compareAlarmValues(current.value, rule.operator, rule.threshold, state.previous.value);
                if (matched) {
                    state.recover = null;
                    if (!state.active && rule.triggerDelayMs > 0) { state.trigger ??= now; deadline = state.trigger + rule.triggerDelayMs; }
                    if (deadline !== null && now < deadline) status = 'pending-trigger';
                    else {
                        deadline = null; activate(state, current); status = 'active';
                    }
                } else {
                    state.trigger = null;
                    if (state.active && rule.autoClear) {
                        if (rule.recoverDelayMs > 0) { state.recover ??= now; deadline = state.recover + rule.recoverDelayMs; }
                        if (deadline !== null && now < deadline) status = 'pending-recover'; else { resolve(state, 'cleared'); deadline = null; }
                    } else { state.recover = null; if (state.active) status = 'active'; }
                }
            }
            if (!remote || remote.status === 'ready') state.previous = structuredClone(current);
            rules.push({ id: rule.id, name: rule.name, sourceMode: rule.sourceMode, status, deadline, currentValue: structuredClone(current.value), ...(remote?.error ? { error: remote.error } : {}) });
        }
        const next = { rules, activeAlarms: [...states.values()].flatMap(state => state.active ? [state.active] : []).sort((a, b) => b.triggeredAt - a.triggeredAt) };
        if (signature(next) !== signature(snapshot)) { snapshot = next; for (const listener of listeners) listener(); }
        schedule();
    }
    const unsubscribe = variables.subscribe(evaluate);
    const unsubscribeSources = sources?.subscribe(evaluate);
    const refreshActive = () => { snapshot = { ...snapshot, activeAlarms: [...states.values()].flatMap(state => state.active ? [state.active] : []).sort((a, b) => b.triggeredAt - a.triggeredAt) }; for (const listener of listeners) listener(); };
    const clear = (ruleId: string) => { if (disposed) return; const state = states.get(ruleId); if (!state) return; resolve(state, 'cleared-manual'); snapshot = { ...snapshot, rules: snapshot.rules.map(rule => rule.id === ruleId && ['active', 'pending-trigger', 'pending-recover'].includes(rule.status) ? { ...rule, status: autoEnabled ? 'idle' : !state.rule.enabled ? 'disabled' : state.rule.muted ? 'muted' : 'evaluation-paused', deadline: null } : rule) }; refreshActive(); schedule(); };
    return {
        adopt(value: unknown) {
            if (disposed) return;
            const rules = readAlarmRules(value), ids = new Set(rules.map(rule => rule.id)); for (const [id, state] of states) if (!ids.has(id)) { resolve(state, 'deleted'); states.delete(id); }
            let changed = rules.length !== snapshot.rules.length;
            for (const rule of rules) { const signature = JSON.stringify(rule), prior = states.get(rule.id); if (!prior || prior.signature !== signature) { if (prior && (prior.rule.enabled && !rule.enabled || !prior.rule.muted && rule.muted)) resolve(prior, !rule.enabled ? 'disabled' : 'suppressed'); states.set(rule.id, { rule, signature, previous: structuredClone(sample(rule)), trigger: null, recover: null, active: prior?.active || null }); changed = true; } }
            if (changed) evaluate();
        },
        evaluate,
        isAutoEvaluationEnabled: () => autoEnabled,
        setAutoEvaluationEnabled(enabled: boolean) { if (disposed || autoEnabled === enabled) return; autoEnabled = enabled; if (!enabled) { clearTimer(); for (const state of states.values()) resolve(state, 'evaluation-paused'); } options.onAutoChange?.(enabled); evaluate(); },
        testRule(ruleId: string, payload: unknown) { if (disposed) throw new Error('告警运行时已释放'); const state = states.get(ruleId); if (!state) throw new Error('告警规则已移除'); const current = { value: alarmNestedValue(payload, state.rule.sourcePath), filter: alarmNestedValue(payload, state.rule.filter.path) }; activate(state, current); state.previous = structuredClone(current); snapshot = { ...snapshot, rules: snapshot.rules.map(rule => rule.id === ruleId ? { ...rule, status: 'active', deadline: null, currentValue: structuredClone(current.value), error: undefined } : rule) }; refreshActive(); schedule(); return state.active!; },
        getSnapshot: () => snapshot,
        getLedgerSnapshot: () => ledger,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        clear,
        clearAlarm(alarmId: string) { const state = [...states.values()].find(state => state.active?.id === alarmId); if (state) clear(state.rule.id); },
        clearAll() { for (const state of states.values()) if (state.active) clear(state.rule.id); },
        acknowledge(alarmId: string) { if (disposed) return; const state = [...states.values()].find(state => state.active?.id === alarmId); if (!state?.active || state.active.acknowledgedAt !== null) return; state.active = { ...state.active, acknowledgedAt: clock() }; record(state.active, 'acknowledged'); refreshActive(); },
        clearHistory() { if (disposed) return; ledger = { history: [] }; for (const listener of listeners) listener(); },
        dispose() { disposed = true; clearTimer(); unsubscribe(); unsubscribeSources?.(); states.clear(); snapshot = { rules: [], activeAlarms: [] }; ledger = { history: [] }; for (const listener of listeners) listener(); listeners.clear(); }
    };
}
