import type { VariableRuntime } from '@w3d/variables';
import { asRecord, type Config, type W3DProject } from '../../core/index.js';
import type { AlarmRule } from '../alarms/values.js';
import { alarmSourceDefinition } from './definition.js';
import { requestSource, sourceTimeout, sourceUrl, type DataSourceOptions, type SourceContext } from './request.js';
import { connectSource } from './socket.js';

export interface DataAccessCatalogItem extends Config { accessCode: string; accessName: string }
export function dataAccessCatalog(value: unknown): DataAccessCatalogItem[] {
    let rows = value;
    for (let depth = 0; depth < 3 && !Array.isArray(rows); depth++) { const row = asRecord(rows); if (Array.isArray(row.records)) { rows = row.records; break; } rows = row.data; }
    return (Array.isArray(rows) ? rows : []).map(value => { const row = asRecord(value); return { ...row, accessCode: String(row.accessCode || '').trim(), accessName: String(row.accessName || row.accessCode || '') }; }).filter(row => row.accessCode);
}
export function createAlarmPreview(variables: VariableRuntime, options: DataSourceOptions, latest: (rule: AlarmRule) => { status: string; payload: unknown }) {
    let disposed = false, current: W3DProject | null = null;
    const operations = new Map<AbortController, { rule?: AlarmRule; signature: string }>();
    const context = (project: W3DProject): SourceContext => ({ global: asRecord(project.dataSourceConfig), apiBaseUrl: String(project.apiBaseUrl || ''), options, variables: Object.fromEntries(variables.list('project').map(item => [item.ref.name, item.value])) });
    const signature = (project: W3DProject, rule: AlarmRule) => { const definition = alarmSourceDefinition(project, rule), ctx = context(project); return JSON.stringify([definition, ctx.global.baseUrl, ctx.global.websocketUrl, ctx.global.timeout, ctx.global.headers, ctx.apiBaseUrl, definition.source?.mode === 'websocket' ? sourceUrl(definition.source, ctx) : null]); };
    async function operation<T>(signal: AbortSignal, rule: AlarmRule | undefined, load: (owned: AbortSignal) => Promise<T>): Promise<T> {
        if (disposed || !current) throw new Error('场景数据运行时尚未就绪或已释放');
        const controller = new AbortController(), cancel = () => controller.abort(signal.reason); if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true });
        operations.set(controller, { rule, signature: rule && rule.sourceMode !== 'variable' ? signature(current, rule) : '' });
        try { controller.signal.throwIfAborted(); const result = await load(controller.signal); controller.signal.throwIfAborted(); if (disposed) throw new DOMException('场景已释放', 'AbortError'); return result; }
        finally { signal.removeEventListener('abort', cancel); operations.delete(controller); }
    }
    return {
        adopt(project: W3DProject) { current = project; for (const [controller, item] of operations) if (item.rule && item.rule.sourceMode !== 'variable' && signature(project, item.rule) !== item.signature) controller.abort(); },
        preview(rule: AlarmRule, signal: AbortSignal): Promise<unknown> {
            return operation(signal, rule, async owned => {
                if (rule.sourceMode === 'variable') { if (!variables.get({ scope: 'project', name: rule.variableName })) throw new Error('变量不存在：' + rule.variableName); return structuredClone(variables.getValue({ scope: 'project', name: rule.variableName })); }
                const project = current!, definition = alarmSourceDefinition(project, rule); if (!definition.source) throw new Error(definition.error);
                const source = definition.source, ctx = context(project);
                if (source.mode === 'websocket') {
                    const existing = latest(rule); if (existing.status === 'ready') return structuredClone(existing.payload);
                    return new Promise<unknown>((resolve, reject) => { let settled = false, stop: (() => void) | undefined; const finish = (error: unknown, payload?: unknown) => { if (settled) return; settled = true; owned.removeEventListener('abort', abort); stop?.(); if (error) reject(error); else resolve(structuredClone(payload)); }, abort = () => finish(owned.reason || new DOMException('已取消', 'AbortError'));
                        owned.addEventListener('abort', abort, { once: true }); if (owned.aborted) { abort(); return; }
                        stop = connectSource({ ...source, socketWaitForMessage: true, autoReconnect: false }, ctx, sample => { if (sample.status === 'ready') finish(null, sample.payload); else if (sample.status === 'source-error') finish(new Error(sample.error)); }); if (settled) stop();
                    });
                }
                const controller = new AbortController(), cancel = () => controller.abort(owned.reason); owned.addEventListener('abort', cancel, { once: true }); let timedOut = false;
                const timer = setTimeout(() => { timedOut = true; controller.abort(); }, sourceTimeout(source, ctx.global));
                try { const payload = await requestSource(source, ctx, controller.signal); controller.signal.throwIfAborted(); return payload; }
                catch (reason) { if (timedOut) throw new Error('数据预览请求超时'); throw reason; }
                finally { clearTimeout(timer); owned.removeEventListener('abort', cancel); }
            });
        },
        list(signal: AbortSignal): Promise<DataAccessCatalogItem[]> { return operation(signal, undefined, async owned => { if (options.fetchDataAccess) return dataAccessCatalog(await options.fetchDataAccess(owned)); const response = await fetch('/w3d-api/data-access/list', { signal: owned }), value: unknown = await response.json(); if (!response.ok || asRecord(value).success === false || typeof asRecord(value).code === 'number' && ![0, 200].includes(Number(asRecord(value).code))) throw new Error(String(asRecord(value).message || '加载数据接入失败')); return dataAccessCatalog(value); }); },
        getStats: () => ({ previews: [...operations.values()].filter(item => item.rule).length, catalogs: [...operations.values()].filter(item => !item.rule).length }),
        dispose() { disposed = true; for (const controller of operations.keys()) controller.abort(); operations.clear(); current = null; }
    };
}
