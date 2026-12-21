import type { VariableRuntime } from '@w3d/variables';
import { asRecord, type Config, type W3DProject } from '../../core/index.js';
import { readAlarmRules, type AlarmRule } from '../alarms/values.js';
import { requestSource, sourceTimeout, sourceUrl, type DataSourceOptions, type SourceContext } from './request.js';
import { connectSource, type SourceSample } from './socket.js';
import { alarmSourceDefinition, alarmSourceKey } from './definition.js';
import { createAlarmPreview } from './preview.js';

export interface AlarmSourceSample { status: 'ready' | 'missing-source' | 'disabled-source' | 'unsupported-source' | 'source-loading' | 'source-waiting' | 'source-error'; payload: unknown; error: string }
interface Plan { key: string; signature: string; source: Config; global: Config; apiBaseUrl: string; interval: number }
interface Entry { plan: Plan; sample: AlarmSourceSample; controller: AbortController | null; timer: ReturnType<typeof setTimeout> | undefined; stop?: () => void }
export interface AlarmSourceProvider { read: (rule: AlarmRule) => AlarmSourceSample; subscribe: (listener: () => void) => () => void }
export const alarmPollingInterval = (value: unknown) => { const n = Number(value); return !Number.isFinite(n) || n <= 0 ? 0 : Math.max(1000, Math.round(n)); };
const keyFor = alarmSourceKey;
export function createAlarmSources(variables: VariableRuntime, options: DataSourceOptions = {}) {
    const entries = new Map<string, Entry>(), unavailable = new Map<string, AlarmSourceSample>(), listeners = new Set<() => void>();
    let disposed = false;
    const read = (rule: AlarmRule): AlarmSourceSample => unavailable.get(keyFor(rule)) || entries.get(keyFor(rule))?.sample || { status: 'missing-source', payload: undefined, error: '数据源未配置或不存在' };
    const preview = createAlarmPreview(variables, options, read);
    const notify = () => { for (const listener of listeners) listener(); };
    const current = (entry: Entry) => !disposed && entries.get(entry.plan.key) === entry;
    const context = (plan: Plan): SourceContext => ({ global: plan.global, apiBaseUrl: plan.apiBaseUrl, options, variables: Object.fromEntries(variables.list('project').map(variable => [variable.ref.name, variable.value])) });
    const publish = (entry: Entry, sample: SourceSample) => { if (!current(entry)) return; entry.sample = { ...sample, payload: sample.status === 'ready' ? sample.payload : entry.sample.payload }; notify(); };
    const stop = (entry: Entry) => { clearTimeout(entry.timer); entry.timer = undefined; entry.controller?.abort(); entry.controller = null; entry.stop?.(); entry.stop = undefined; };
    const schedule = (entry: Entry) => { clearTimeout(entry.timer); entry.timer = undefined; if (current(entry) && !entry.controller && entry.plan.interval) entry.timer = setTimeout(() => { void load(entry); }, entry.plan.interval); };
    async function load(entry: Entry) {
        if (!current(entry) || entry.controller) return;
        clearTimeout(entry.timer); entry.timer = undefined;
        const controller = new AbortController(); entry.controller = controller;
        publish(entry, { status: 'source-loading', payload: undefined, error: '' });
        let timedOut = false;
        const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, sourceTimeout(entry.plan.source, entry.plan.global));
        try {
            const payload = await requestSource(entry.plan.source, context(entry.plan), controller.signal);
            if (!controller.signal.aborted) publish(entry, { status: 'ready', payload, error: '' });
        } catch (reason) {
            if (!controller.signal.aborted || timedOut) publish(entry, { status: 'source-error', payload: undefined, error: timedOut ? '数据请求超时' : reason instanceof Error ? reason.message : '数据加载失败' });
        } finally { clearTimeout(timeout); if (entry.controller === controller) { entry.controller = null; schedule(entry); } }
    }
    return {
        adopt(project: W3DProject, enabled = true) {
            if (disposed) return;
            preview.adopt(project);
            const config = asRecord(project.dataSourceConfig), global = { baseUrl: config.baseUrl, websocketUrl: config.websocketUrl, timeout: config.timeout, headers: config.headers }, plans = new Map<string, Plan>(), previousUnavailable = JSON.stringify([...unavailable]); unavailable.clear();
            const fail = (key: string, status: AlarmSourceSample['status'], error: string) => unavailable.set(key, { status, payload: undefined, error });
            for (const rule of readAlarmRules(project.alarmRules)) {
                if (!enabled || !rule.enabled || rule.muted || rule.sourceMode === 'variable') continue;
                const key = keyFor(rule), definition = alarmSourceDefinition(project, rule), source = definition.source;
                if (!source) { fail(key, definition.status, definition.error); continue; }
                const interval = source.mode === 'websocket' ? 0 : alarmPollingInterval(rule.pollingIntervalMs ?? 30000), prior = plans.get(key);
                const plan = { key, source, global, apiBaseUrl: String(project.apiBaseUrl || ''), interval, signature: '' };
                plan.signature = JSON.stringify([source, global, plan.apiBaseUrl, source.mode === 'websocket' ? sourceUrl(source, context(plan)) : null]);
                if (!prior || interval > 0 && (!prior.interval || interval < prior.interval)) plans.set(key, plan);
            }
            let changed = previousUnavailable !== JSON.stringify([...unavailable]);
            for (const [key, entry] of entries) if (!plans.has(key) || plans.get(key)?.signature !== entry.plan.signature) { entries.delete(key); stop(entry); changed = true; }
            const created: Entry[] = [];
            for (const [key, plan] of plans) {
                const entry = entries.get(key);
                if (entry) { const changed = entry.plan.interval !== plan.interval; entry.plan = plan; if (changed) schedule(entry); continue; }
                const next: Entry = { plan, sample: { status: 'source-loading', payload: undefined, error: '' }, controller: null, timer: undefined }; entries.set(key, next); created.push(next); changed = true;
            }
            // 先登记全部来源，再启动同步回调，避免把同一轮其它来源误判为缺失。
            if (changed) notify();
            for (const entry of created) if (entry.plan.source.mode === 'websocket') entry.stop = connectSource(entry.plan.source, context(entry.plan), sample => publish(entry, sample)); else void load(entry);
        },
        read,
        preview: preview.preview,
        listDataAccess: preview.list,
        getPreviewStats: preview.getStats,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        refresh() { for (const entry of entries.values()) if (entry.plan.source.mode !== 'websocket') void load(entry); },
        getStats: () => ({ sources: entries.size, requests: [...entries.values()].filter(entry => entry.controller).length, timers: [...entries.values()].filter(entry => entry.timer !== undefined).length, sockets: [...entries.values()].filter(entry => entry.stop).length }),
        dispose() { disposed = true; preview.dispose(); for (const entry of entries.values()) stop(entry); entries.clear(); unavailable.clear(); listeners.clear(); }
    };
}
