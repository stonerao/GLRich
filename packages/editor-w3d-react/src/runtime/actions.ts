import { createComponentEventSystem, getModelHitIdentity, type Component } from '@w3d/engine';
import { createComponentMetadata } from '@w3d/components/catalog';
import { getEventMetadata } from '@w3d/model';
import type { VariableRuntime } from '@w3d/variables';
import { asRecord, type Config, type W3DComponent, type W3DProject } from '../core/index.js';
import type { createComponentDataRuntime } from './data/binding/runtime.js';

interface Entry { document: W3DComponent; instance: Component }
interface Attached { entry: Entry; signature: string; events: Config[]; releasing: boolean }
const baseEvents = new Set(['show', 'hide', 'visibilityChange']);
const subrouteChange = 'onSubrouteChange';
const managedLifecycle = new Set(['onLoaded', 'onMounted', 'onUnmount', subrouteChange]);

export function createSceneActions(entries: () => Entry[], variables: VariableRuntime, data: ReturnType<typeof createComponentDataRuntime>, onError?: (message: string) => void) {
    const attached = new Map<string, Attached>(), requests = new Map<AbortController, string>(), initialized = new WeakSet<Component>();
    const initializing = new Map<Component, Promise<void>>();
    let initializationTail: Promise<void> = Promise.resolve(), subrouteTail: Promise<void> = Promise.resolve();
    let project: W3DProject | null = null, enabled = false, disposed = false, closing = false;
    let shutdownPromise: Promise<void> | undefined;
    const component = (id: string): (W3DComponent & { instance: Component }) | null => {
        const record = attached.get(id);
        const entry = record?.releasing ? record.entry : entries().find(item => item.document.id === id);
        return entry ? { ...entry.document, events: record?.events || entry.document.events, instance: entry.instance } : null;
    };
    const definitions = ({ document }: Entry): Config[] => (Array.isArray(document.events) ? document.events.map(asRecord) : []).map(event => ({ ...event, enabled: event.enabled !== false }));
    const current = (id: string, event: Config) => {
        const record = attached.get(id);
        return !disposed && record?.events.includes(event) === true && (record.releasing ? event.type === 'onUnmount' : enabled && !closing);
    };
    const system = createComponentEventSystem({
        componentStore: { getComponentById: component, get components() { return entries().map(item => ({ ...item.document, instance: item.instance })); } },
        variableStore: {
            get variables() { return variables.list('project').map(variable => ({ ...variable, name: variable.ref.name })); },
            getValue: (name: string) => variables.getValue({ scope: 'project', name }),
            getVariableByName: (name: string) => { const variable = variables.get({ scope: 'project', name }); return variable ? { ...variable, name } : null; },
            setVariableValueByName: (name: string, value: unknown) => { if (!disposed) variables.setValue({ scope: 'project', name }, value, { origin: 'w3d-event' }); }
        },
        dataSourceStore: {
            getPublicDataSourceById: (id: string) => { const sources = asRecord(project?.dataSourceConfig).publicDataSources; return (Array.isArray(sources) ? sources.map(asRecord) : []).find(source => source.id === id); },
            get globalConfig() { return asRecord(project?.dataSourceConfig); },
            get headersObject() { return {}; }
        },
        getEventMetadata,
        getComponentEventDefinition: (type: string, name: string) => getEventMetadata(name) || (baseEvents.has(name) ? { name } : createComponentMetadata(type)?.eventDefinitions?.find(event => event.name === name) || null),
        getModelHitIdentity,
        isCurrent: current,
        onError(failure: { componentId: string; eventType: string; message: string }) {
            const name = component(failure.componentId)?.name || failure.componentId;
            onError?.(`${name} 的 ${failure.eventType} 执行失败：${failure.message}`);
        },
        async executeRuntimeDataSource({ componentId, source }: { componentId: string; source: Config }) {
            const controller = new AbortController(); requests.set(controller, componentId);
            const record = attached.get(componentId);
            try { return await data.read(componentId, source, controller.signal, record?.releasing ? record.entry.document : undefined); }
            finally { requests.delete(controller); }
        }
    });
    type EventResult = Awaited<ReturnType<typeof system.triggerEvent>>;
    const releases = new WeakMap<Component, Promise<EventResult>>();
    function unbind(record: Attached) {
        for (const [controller, id] of requests) if (id === record.entry.document.id) controller.abort();
        for (const event of record.events) system.detachEventFromInstance(record.entry.instance, event);
        const instance = record.entry.instance as Component & { setEventInteractiveMeshes?: (value: unknown) => void };
        if (record.entry.document.type === 'ModelLoader') instance.setEventInteractiveMeshes?.(false);
    }
    function detach(record: Attached) {
        if (attached.get(record.entry.document.id) === record) attached.delete(record.entry.document.id);
        unbind(record);
    }
    function release(id: string): Promise<EventResult | undefined> {
        const record = attached.get(id);
        if (!record) return Promise.resolve(undefined);
        const pending = releases.get(record.entry.instance);
        if (pending) return pending;
        record.releasing = true;
        unbind(record);
        const work = Promise.resolve().then(async () => {
            await initializing.get(record.entry.instance)?.catch(() => {});
            return system.triggerEvent(id, 'onUnmount', record.entry.instance);
        })
            .finally(() => detach(record));
        releases.set(record.entry.instance, work);
        return work;
    }
    function sync() {
        if (disposed || closing) return;
        if (!enabled && !attached.size) return;
        const available = entries(), byId = new Map(available.map(entry => [entry.document.id, entry]));
        for (const [id, record] of attached) {
            if (record.releasing) continue;
            const entry = byId.get(id);
            if (!enabled || !entry || entry.instance !== record.entry.instance ||
                (entry.document.events !== record.entry.document.events && JSON.stringify(definitions(entry)) !== record.signature)) detach(record);
            else record.entry = entry;
        }
        if (!enabled) return;
        for (const entry of available) {
            if (releases.has(entry.instance)) continue;
            const prior = attached.get(entry.document.id), events = prior?.events ?? definitions(entry);
            if (!prior) {
                const record = { entry, events, signature: JSON.stringify(events), releasing: false }; attached.set(entry.document.id, record);
                // 宿主负责生命周期和切页事件，避免与 SDK 回调重复。
                for (const event of events) if (event.enabled && !managedLifecycle.has(String(event.type))) system.attachEventToInstance(entry.instance, event, entry.document.id);
            }
            const instance = entry.instance as Component & { setEventInteractiveMeshes?: (value: unknown) => void };
            if (entry.document.type === 'ModelLoader') {
                const meshes = system.deriveModelLoaderEventInteractiveMeshes({ ...entry.document, instance }, events);
                if (JSON.stringify(asRecord(instance.config).eventInteractiveMeshes) !== JSON.stringify(meshes)) instance.setEventInteractiveMeshes?.(meshes);
            }
        }
    }
    const triggerConfigured = async (id: string, type: string, options: { args?: unknown[]; payload?: unknown; mode?: string } = {}) => {
        if (disposed || closing || !enabled || attached.get(id)?.releasing) throw new Error('场景事件尚未启用或已释放');
        if (!component(id)) throw new Error('组件实例不存在');
        return system.triggerComponentEvent(id, type, options);
    };
    return {
        adopt(next: W3DProject, active: boolean) { if (closing || disposed) return; project = next; if (enabled && !active) for (const controller of requests.keys()) controller.abort(); enabled = active; sync(); },
        sync,
        async initialize(ready: (component: W3DComponent, instance: Component) => boolean = () => true) {
            if (closing || disposed) return;
            const pending: Promise<void>[] = [];
            for (const [id, record] of attached) {
                if (record.releasing || initialized.has(record.entry.instance) || !ready(record.entry.document, record.entry.instance)) continue;
                let work = initializing.get(record.entry.instance);
                if (!work) {
                    work = initializationTail.catch(() => {}).then(async () => {
                        for (const type of ['onLoaded', 'onMounted']) {
                            if (closing || disposed || record.releasing || attached.get(id) !== record) break;
                            const result = await system.triggerEvent(id, type, record.entry.instance);
                            if (!closing && !disposed && attached.get(id) === record && !result.success) throw new Error(result.data.find(item => !item.success)?.message || `${type} 执行失败`);
                        }
                    }).finally(() => { initializing.delete(record.entry.instance); initialized.add(record.entry.instance); });
                    initializing.set(record.entry.instance, work);
                    initializationTail = work;
                }
                pending.push(work);
            }
            await Promise.all(pending);
        },
        release,
        detach(id: string) { const record = attached.get(id); if (record) detach(record); },
        trigger: (id: string, type: string, ...args: unknown[]) => triggerConfigured(id, type, { args }),
        triggerConfigured,
        dispatchSubrouteChange(route: { pageUid: string; pageCode: string; pageName: string; previousPageUid: string; previousPageCode: string }) {
            subrouteTail = subrouteTail.then(async () => {
                for (const [id, record] of attached) {
                    if (disposed || closing || !enabled) return;
                    if (!record.releasing && record.events.some(event => event.enabled && event.type === subrouteChange)) {
                        await system.triggerEvent(id, subrouteChange, { ...route }, record.entry.instance);
                    }
                }
            }).catch(reason => onError?.(reason instanceof Error ? reason.message : '子路由事件执行失败'));
        },
        getStats: () => ({ components: attached.size, handlers: [...attached.values()].reduce((count, record) => count + record.events.filter(event => event.enabled).length, 0), requests: requests.size, enabled: enabled && !disposed && !closing }),
        shutdown() {
            if (shutdownPromise) return shutdownPromise;
            closing = true;
            enabled = false;
            const pending = [...attached.keys()].map(release);
            shutdownPromise = Promise.allSettled(pending).then(() => undefined);
            return shutdownPromise;
        },
        dispose() { if (disposed) return; for (const record of [...attached.values()]) detach(record); disposed = true; enabled = false; project = null; for (const controller of requests.keys()) controller.abort(); requests.clear(); }
    };
}
