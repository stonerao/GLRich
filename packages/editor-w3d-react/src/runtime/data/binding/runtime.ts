import type { VariableRuntime } from '@w3d/variables';
import { asRecord, type Config, type W3DComponent, type W3DProject } from '../../../core/index.js';
import { requestSourceResult, sourceRequestPreview, sourceTimeout, type DataSourceOptions, type SourceContext, type SourceResult, type SourceRequestPreview } from '../request.js';
import { connectSource } from '../socket.js';
import { connectMqttSource } from '../mqtt.js';
import { dataAccessCatalog } from '../preview.js';
import { bindingValidation, bindingValue, localBindingValue, projectBindingValue, resolveBindingSource } from './value.js';
import { activeMethodBindings, componentBindingMethods, type ComponentDataMethodHost } from './methods.js';

export interface ComponentDataState { componentId: string; sourceId: string; status: string; error: string; raw?: unknown; fullData?: unknown; value?: unknown; updatedAt: number | null; attempts?: number; successes?: number; startedAt?: number | null; finishedAt?: number | null; durationMs?: number | null; lastRequest?: SourceRequestPreview }
interface Entry { componentId: string; source: Config; resolved: Config; signature: string; state: ComponentDataState; controller?: AbortController; timer?: ReturnType<typeof setTimeout>; interval?: ReturnType<typeof setInterval>; scheduled: boolean; stop?: () => void; order: number; generation: number; methodQueue: Promise<void> }
export function createComponentDataRuntime(variables: VariableRuntime, options: DataSourceOptions, changed: () => void, methodHost?: ComponentDataMethodHost) {
    const byComponent = new Map<string, Entry[]>();
    const entries = new Map<string, Entry>(), listeners = new Set<() => void>(), previews = new Map<AbortController, { id: string; binding: unknown; signature: string; source: Config }>(), catalogs = new Set<AbortController>();
    let project: W3DProject | null = null, disposed = false, suspended = false, auto = false, sequence = 0, snapshot: ComponentDataState[] = [];
    const key = (id: string, source: string) => JSON.stringify([id, source]);
    const global = () => { const config = asRecord(project?.dataSourceConfig); return { baseUrl: config.baseUrl, websocketUrl: config.websocketUrl, mqttUrl: config.mqttUrl, timeout: config.timeout, headers: config.headers }; };
    const context = (apiBaseUrl?: string): SourceContext => ({ global: global(), apiBaseUrl: apiBaseUrl ?? String(project?.apiBaseUrl || ''), options, variables: Object.fromEntries(variables.list('project').map(item => [item.ref.name, item.value])) });
    const definition = (source: Config) => { if (!project) throw new Error('数据运行时尚未就绪'); return resolveBindingSource(project, source); };
    const sourcePlan = (source: Config) => { try { const resolved = definition(source); return { resolved, signature: JSON.stringify([resolved, global(), project?.apiBaseUrl]), error: '' }; } catch (reason) { const error = reason instanceof Error ? reason.message : String(reason); return { resolved: source, signature: JSON.stringify([source, error, global(), project?.apiBaseUrl]), error }; } };
    const signature = (source: Config) => sourcePlan(source).signature;
    const publish = () => { snapshot = [...entries.values()].map(entry => entry.state); for (const listener of listeners) listener(); };
    const current = (entry: Entry) => !disposed && !suspended && entries.get(key(entry.componentId, String(entry.source.id))) === entry;
    const setState = (entry: Entry, patch: Partial<ComponentDataState>) => { if (!current(entry)) return; entry.state = { ...entry.state, ...patch }; publish(); };
    const begin = (entry: Entry) => setState(entry, { attempts: (entry.state.attempts || 0) + 1, startedAt: Date.now(), finishedAt: null, durationMs: null, lastRequest: undefined });
    const finish = (entry: Entry) => ({ finishedAt: Date.now(), durationMs: entry.state.durationMs ?? Math.max(0, Date.now() - (entry.state.startedAt ?? Date.now())) });
    const stop = (entry: Entry) => { entry.generation++; entry.methodQueue = Promise.resolve(); clearTimeout(entry.timer); clearInterval(entry.interval); entry.timer = undefined; entry.interval = undefined; entry.controller?.abort(); entry.controller = undefined; entry.stop?.(); entry.stop = undefined; };
    const methods = (component: W3DComponent) => methodHost?.methods(component) || componentBindingMethods(component);
    const apply = async (entry: Entry, result: SourceResult) => {
        if (!current(entry)) return;
        const value = bindingValue(entry.source, result.data, result.fullData), bindings = activeMethodBindings(entry.source), component = project!.components.find(component => component.id === entry.componentId)!;
        projectBindingValue(component, entry.source, value);
        const generation = entry.generation, order = entry.order = ++sequence, active = () => current(entry) && entry.generation === generation;
        setState(entry, { status: bindings.length ? 'applying' : 'ready', error: '', raw: structuredClone(result.data), fullData: structuredClone(result.fullData), value: structuredClone(value), updatedAt: Date.now(), ...finish(entry) });
        changed();
        if (bindings.length) {
            // 实时消息依次调用；停止或换源后，未开始的方法不能进入新实例。
            const pending = entry.methodQueue.catch(() => {}).then(async () => { if (active()) await methodHost!.invoke(entry.componentId, bindings, value, active); });
            entry.methodQueue = pending;
            try { await pending; } catch (reason) { if (active() && entry.order === order) setState(entry, { status: 'error', error: reason instanceof Error ? reason.message : '组件方法执行失败' }); return; }
        }
        if (active()) setState(entry, { successes: (entry.state.successes || 0) + 1, ...(entry.order === order ? { status: 'ready', error: '' } : {}) });
    };
    async function read(source: Config, signal: AbortSignal, onRequest?: (request: SourceRequestPreview) => void, apiBaseUrl?: string): Promise<SourceResult> {
        const resolved = definition(source), mode = String(resolved.mode || 'http');
        if (!['http', 'data-access', 'local', 'websocket', 'mqtt'].includes(mode)) throw new Error('数据源模式尚未接入：' + mode);
        signal.throwIfAborted(); if (mode === 'local') { onRequest?.(sourceRequestPreview(resolved, context())); return { data: localBindingValue(resolved) }; }
        if (mode === 'websocket' || mode === 'mqtt') return new Promise((resolve, reject) => { let settled = false, off: (() => void) | undefined; const finish = (error: unknown, payload?: unknown) => { if (settled) return; settled = true; signal.removeEventListener('abort', cancel); off?.(); if (error) reject(error); else resolve({ data: payload }); }, cancel = () => finish(signal.reason || new DOMException('已取消', 'AbortError')); signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) { cancel(); return; } off = (mode === 'mqtt' ? connectMqttSource : connectSource)({ ...resolved, ...(mode === 'mqtt' ? { mqttClientId: 'w3dp_' + crypto.randomUUID().replaceAll('-', '').slice(0, 16), mqttClean: true } : {}), socketWaitForMessage: true, mqttWaitForMessage: true, autoReconnect: false }, context(apiBaseUrl), sample => { if (sample.status === 'ready') finish(null, sample.payload); else if (sample.status === 'source-error') finish(new Error(sample.error)); }); if (settled) off(); });
        const controller = new AbortController(), cancel = () => controller.abort(signal.reason); signal.addEventListener('abort', cancel, { once: true }); let timeout = false;
        const timer = setTimeout(() => { timeout = true; controller.abort(); }, sourceTimeout(resolved, global()));
        try { const result = await requestSourceResult(resolved, context(apiBaseUrl), controller.signal, onRequest); controller.signal.throwIfAborted(); return result; }
        catch (reason) { if (timeout) throw new Error('数据请求超时'); throw reason; }
        finally { clearTimeout(timer); signal.removeEventListener('abort', cancel); }
    }
    const schedule = (entry: Entry) => {
        if (!current(entry) || !auto || entry.scheduled) return;
        // 自动触发由组件保存的来源决定，公共来源解析后的传输模式不能改变触发条件。
        const source = entry.source, mode = String(source.mode || 'http').trim().toLowerCase(), realtime = ['websocket', 'mqtt'].includes(mode), seconds = Number(source.timeout || 0);
        const interval = mode === 'data-access' && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0, runOnLoad = source.runOnLoad === true || realtime;
        if (!runOnLoad && !interval) return;
        const startup = Number(source.startupDelaySeconds || 0), delay = Number.isFinite(startup) && startup > 0 ? startup * 1000 : 0;
        entry.scheduled = true;
        entry.timer = setTimeout(() => {
            entry.timer = undefined;
            if (!current(entry) || !auto) { entry.scheduled = false; return; }
            void execute(entry);
            if (interval && current(entry) && auto) entry.interval = setInterval(() => { if (current(entry) && auto) void execute(entry); }, interval);
        }, delay + (runOnLoad ? 0 : interval));
    };
    async function execute(entry: Entry, apiBaseUrl?: string) {
        if (!current(entry) || entry.controller || entry.stop) return;
        begin(entry);
        let controller: AbortController | undefined;
        try {
            const bindings = activeMethodBindings(entry.source);
            if (bindings.length) {
                if (!methodHost) throw new Error('当前宿主尚未提供组件方法调用');
                const available = methods(project!.components.find(component => component.id === entry.componentId)!);
                for (const binding of bindings) if (!available.some(method => method.name === String(binding.methodName).trim())) throw new Error('组件方法不在当前目录：' + String(binding.methodName));
            }
            entry.resolved = definition(entry.source);
            if (entry.resolved.mode === 'websocket' || entry.resolved.mode === 'mqtt') {
                let connecting = false; const generation = entry.generation;
                setState(entry, { lastRequest: sourceRequestPreview(entry.resolved, context(apiBaseUrl)) });
                entry.stop = (entry.resolved.mode === 'mqtt' ? connectMqttSource : connectSource)(entry.resolved, context(apiBaseUrl), sample => {
                    if (!current(entry) || entry.generation !== generation) return;
                    if (sample.status === 'source-loading') { if (connecting) begin(entry); connecting = true; setState(entry, { lastRequest: sourceRequestPreview(entry.resolved, context(apiBaseUrl)) }); }
                    if (sample.status === 'ready') void apply(entry, { data: sample.payload }).catch(reason => { if (current(entry) && entry.generation === generation) setState(entry, { status: 'error', error: reason instanceof Error ? reason.message : '数据处理失败', ...finish(entry) }); });
                    else setState(entry, { status: sample.status, error: sample.error, ...(sample.status === 'source-error' ? finish(entry) : {}) });
                });
                return;
            }
            controller = new AbortController(); entry.controller = controller; setState(entry, { status: 'loading', error: '' }); const raw = await read(entry.source, controller.signal, lastRequest => setState(entry, { lastRequest }), apiBaseUrl); if (current(entry) && !controller.signal.aborted) await apply(entry, raw);
        } catch (reason) { if (current(entry) && !controller?.signal.aborted) setState(entry, { status: 'error', error: reason instanceof Error ? reason.message : '数据请求失败', ...finish(entry) }); }
        finally { if (entry.controller === controller) entry.controller = undefined; }
    }
    async function previewRead(componentId: string, source: Config, signal: AbortSignal, retiringOwner?: W3DComponent): Promise<SourceResult> {
            const component = project?.components.find(component => component.id === componentId) || (retiringOwner?.id === componentId ? retiringOwner : undefined); if (disposed || !component) throw new Error('组件已移除或场景已释放');
            const controller = new AbortController(), cancel = () => controller.abort(signal.reason); signal.addEventListener('abort', cancel, { once: true }); if (signal.aborted) cancel(); previews.set(controller, { id: componentId, binding: component.dataBinding, signature: signature(source), source });
            try { const result = await read(source, controller.signal); controller.signal.throwIfAborted(); return result; } finally { previews.delete(controller); signal.removeEventListener('abort', cancel); }
    }
    return {
        adopt(next: W3DProject, automatic: boolean) {
            if (disposed || suspended) return; project = next; auto = automatic; const plans = new Map<string, { component: W3DComponent; source: Config; resolved: Config; signature: string; error: string }>();
            for (const component of next.components) { const binding = asRecord(component.dataBinding); if (binding.enabled !== true) continue; for (const source of (Array.isArray(binding.sources) ? binding.sources : []).map(asRecord)) if (source.id && source.enabled !== false) { const plan = sourcePlan(source); plans.set(key(component.id, String(source.id)), { component, source, ...plan, signature: JSON.stringify([plan.signature, component.name, component.type]) }); } }
            let altered = false, hadValues = false;
            for (const [id, entry] of entries) if (!plans.has(id) || plans.get(id)!.signature !== entry.signature) { entries.delete(id); hadValues ||= entry.order > 0; stop(entry); altered = true; }
            for (const [id, plan] of plans) if (!entries.has(id)) {
                const entry: Entry = { componentId: plan.component.id, source: plan.source, resolved: plan.resolved, signature: plan.signature, state: { componentId: plan.component.id, sourceId: String(plan.source.id), status: plan.error ? 'error' : 'idle', error: plan.error, updatedAt: null, attempts: 0, successes: 0, startedAt: null, finishedAt: null, durationMs: null }, scheduled: false, order: 0, generation: 0, methodQueue: Promise.resolve() }; entries.set(id, entry); altered = true;
            }
            for (const [id, entry] of entries) {
                if (!automatic && entry.timer !== undefined) { clearTimeout(entry.timer); entry.timer = undefined; entry.scheduled = false; }
                else if (automatic && !plans.get(id)!.error) schedule(entry);
            }
            for (const [controller, operation] of previews) if (next.components.find(component => component.id === operation.id)?.dataBinding !== operation.binding || signature(operation.source) !== operation.signature) controller.abort();
            if (altered) {
                byComponent.clear();
                for (const entry of entries.values()) {
                    const group = byComponent.get(entry.componentId);
                    if (group) group.push(entry); else byComponent.set(entry.componentId, [entry]);
                }
                publish();
            }
            if (hadValues) changed();
        },
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        methods(componentId: string) { const component = project?.components.find(component => component.id === componentId); return component ? methods(component) : []; },
        async execute(componentId: string, sourceId: string, apiBaseUrl?: string) {
            const entry = entries.get(key(componentId, sourceId)); if (suspended || !entry) throw new Error('组件数据绑定或来源未启用');
            if (entry.stop && ['error', 'source-error'].includes(entry.state.status)) stop(entry);
            await execute(entry, apiBaseUrl);
            if (!current(entry)) throw new Error('组件数据来源已变化或已停止');
            return entry.state;
        },
        disconnect(componentId: string, sourceId: string) { const entry = entries.get(key(componentId, sourceId)); if (entry) { stop(entry); setState(entry, { status: 'disconnected', error: '', ...(entry.state.startedAt !== null ? finish(entry) : {}) }); } },
        describe(componentId: string, source: Config) { if (disposed || !project?.components.some(component => component.id === componentId)) throw new Error('组件已移除或场景已释放'); return sourceRequestPreview(definition(source), context()); },
        read: previewRead,
        async preview(componentId: string, source: Config, signal: AbortSignal) { const result = await previewRead(componentId, source, signal), value = bindingValue(source, result.data, result.fullData), component = project?.components.find(item => item.id === componentId); return { raw: result.data, fullData: result.fullData, value, validation: bindingValidation(component?.type || '', source, value) }; },
        async list(signal: AbortSignal) { if (disposed) throw new Error('数据运行时已释放'); if (!options.fetchDataAccess) throw new Error('当前宿主尚未提供数据接入目录'); const controller = new AbortController(), cancel = () => controller.abort(signal.reason); if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true }); catalogs.add(controller); try { controller.signal.throwIfAborted(); const rows = await options.fetchDataAccess(controller.signal); controller.signal.throwIfAborted(); return dataAccessCatalog(rows); } finally { catalogs.delete(controller); signal.removeEventListener('abort', cancel); } },
        project(component: W3DComponent) { return byComponent.get(component.id)?.filter(entry => entry.order).sort((a, b) => a.order - b.order).reduce((value, entry) => projectBindingValue(value, entry.source, entry.state.value), component) ?? component; },
        getStats: () => ({ sources: entries.size, requests: [...entries.values()].filter(entry => entry.controller).length, sockets: [...entries.values()].filter(entry => entry.stop).length, timers: [...entries.values()].filter(entry => entry.timer !== undefined || entry.interval !== undefined).length, previews: previews.size, catalogs: catalogs.size }),
        suspend() { suspended = true; for (const entry of entries.values()) stop(entry); for (const controller of previews.keys()) controller.abort(); for (const controller of catalogs) controller.abort(); },
        dispose() { disposed = true; for (const entry of entries.values()) stop(entry); for (const controller of previews.keys()) controller.abort(); for (const controller of catalogs) controller.abort(); catalogs.clear(); previews.clear(); entries.clear(); byComponent.clear(); snapshot = []; for (const listener of listeners) listener(); listeners.clear(); project = null; }
    };
}
