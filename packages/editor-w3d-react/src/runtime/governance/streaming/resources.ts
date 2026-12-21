import type { Component, Scene } from '@w3d/engine';
import { componentReadiness } from '@w3d/components/componentReadiness';
import { createComponentMetadata } from '@w3d/components/catalog';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { W3DComponent } from '../../../core/index.js';
import { ModelMeasurements } from '../measurements.js';
import type { StreamResource } from './projection.js';
import type { ResidentStats } from './plan.js';

export interface ResidentHandle { name: string; instance: Component; resource: StreamResource }
export interface StreamAuthorHost {
    lookup(component: W3DComponent): Component | undefined;
    current(id: string): W3DComponent | undefined;
    managed(component: W3DComponent): boolean;
    attached(component: W3DComponent, instance: Component): void;
    releasing?(component: W3DComponent, instance: Component): void | Promise<unknown>;
    detached(component: W3DComponent, instance: Component): void;
}
export function manifestResourceComponent(resource: StreamResource): W3DComponent {
    return { id: resource.runtimeId, name: resource.name, type: resource.componentType, config: resource.config, visible: true, previewVisible: true, locked: true };
}
export function residentStats(handle: ResidentHandle, measurements = new ModelMeasurements()): ResidentStats {
    if (handle.resource.componentType !== 'ModelLoader') return { ...handle.resource.stats, resources: 1 };
    return measurements.read(handle.instance as unknown as ModelLoader).residentStats();
}
function waitForResource(scene: Scene, type: string, instance: Component, signal: AbortSignal): Promise<void> {
    const readiness = scene.getRuntimeService('readiness');
    return new Promise((resolve, reject) => {
        let settled = false;
        const finish = (error?: unknown) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            off();
            instance.off('loadProgress', progress);
            signal.removeEventListener('abort', cancelled);
            if (error) reject(error); else resolve();
        };
        const check = () => { if (settled) return; const state = componentReadiness(type, instance); if (state.error) finish(new Error(String(state.error))); else if (state.resources && state.bindings) finish(); };
        const cancelled = () => finish(signal.reason || new DOMException('分片加载已取消', 'AbortError'));
        const off = readiness.subscribe(() => queueMicrotask(check));
        const timeout = () => finish(new Error('分片资源等待超时'));
        let timer = setTimeout(timeout, readiness.getWaitBudget()), loaded = 0;
        const progress = (event: { transfer?: { loaded: number } }) => {
            const bytes = event.transfer?.loaded ?? 0;
            if (bytes <= loaded) return;
            loaded = bytes;
            clearTimeout(timer);
            timer = setTimeout(timeout, readiness.getWaitBudget());
        };
        instance.on('loadProgress', progress);
        signal.addEventListener('abort', cancelled, { once: true }); if (signal.aborted) cancelled(); else check();
    });
}
export function createManifestResourceLoader(scene: Scene, register: (type: string) => Promise<void>, authors?: StreamAuthorHost, beforeRelease?: (handle: ResidentHandle) => void, visibleInScene?: (component: W3DComponent) => boolean) {
    const handles = new Set<ResidentHandle>(), byInstance = new WeakMap<Component, ResidentHandle>();
    const releases = new Map<ResidentHandle, Promise<void>>();
    const loading = new Map<string, Promise<ResidentHandle>>();
    const destroyed = new WeakSet<Component>();
    const lifetime = new AbortController();
    let disposal: Promise<void> | undefined;
    const destroy = (name: string, instance: Component) => {
        if (destroyed.has(instance)) return;
        destroyed.add(instance);
        if (scene.componentManager.get(name) === instance) scene.remove(name);
        else instance.dispose();
    };
    const release = (handle: ResidentHandle): Promise<void> => {
        const pending = releases.get(handle);
        if (pending) return pending;
        if (!handles.has(handle)) return Promise.resolve();
        const work = (async () => {
            handle.instance.setVisible(false, { emit: false });
            beforeRelease?.(handle);
            if (handle.resource.component) await authors?.releasing?.(handle.resource.component, handle.instance);
        })().finally(() => {
            try {
                destroy(handle.name, handle.instance);
            } finally {
                handles.delete(handle);
                byInstance.delete(handle.instance);
                releases.delete(handle);
                if (handle.resource.component) authors?.detached(handle.resource.component, handle.instance);
            }
        });
        releases.set(handle, work);
        return work;
    };
    const adopt = (resource: StreamResource) => {
        if (lifetime.signal.aborted) return undefined;
        const instance = resource.component ? authors?.lookup(resource.component) : undefined;
        if (!instance || !resource.component) return undefined;
        const existing = byInstance.get(instance);
        if (existing && releases.has(existing)) return undefined;
        if (existing) { existing.resource = resource; return existing; }
        const handle = { name: resource.component.name, instance, resource }; handles.add(handle); byInstance.set(instance, handle); return handle;
    };
    async function load(id: string, resource: StreamResource, signal: AbortSignal): Promise<ResidentHandle> {
        signal.throwIfAborted();
        await register(resource.componentType);
        signal.throwIfAborted();
        const name = resource.component?.name || '__w3d_chunk__' + JSON.stringify(id);
        await Promise.all([...releases].filter(([handle]) => handle.name === name).map(([, pending]) => pending));
        signal.throwIfAborted();
        let handle = adopt(resource);
        if (!handle && scene.componentManager.get(name)) throw new Error('分块运行时名称已被占用：' + name);
        const cancel = () => {
            // load 的 catch 会等待同一个释放任务，并把失败交回加载调度器。
            if (handle) void release(handle).catch(() => {});
            else {
                const instance = scene.componentManager.get(name);
                if (instance) destroy(name, instance);
            }
        };
        signal.addEventListener('abort', cancel, { once: true });
        try {
            if (!handle) {
                const metadata = createComponentMetadata(resource.componentType);
                const instance = await scene.add(resource.componentType, { ...structuredClone(metadata?.defaultConfig || {}), ...structuredClone(resource.config), name, id, ...(!resource.component ? { largeScene: { enabled: true, organization: resource.organization } } : {}) });
                handle = { name, instance, resource };
                handles.add(handle); byInstance.set(instance, handle);
                signal.throwIfAborted();
                instance.setVisible(false, { emit: false });
                if (resource.component) authors?.attached(resource.component, instance);
                else { instance.componentScene.userData.w3dManifestResourceId = id; instance.componentScene.userData.w3dManifestPickable = resource.pickable; }
            }
            signal.throwIfAborted();
            await waitForResource(scene, resource.componentType, handle.instance, signal);
            signal.throwIfAborted();
            return handle;
        } catch (reason) {
            if (handle) await release(handle);
            throw reason;
        } finally {
            signal.removeEventListener('abort', cancel);
        }
    }
    return {
        entries: () => [...handles],
        isReleasing(instance: Component) { const handle = byInstance.get(instance); return Boolean(handle && releases.has(handle)); },
        waitForRelease(instance: Component) { const handle = byInstance.get(instance); return handle ? releases.get(handle) || Promise.resolve() : Promise.resolve(); },
        adopt,
        ready(handle: ResidentHandle) { const state = componentReadiness(handle.resource.componentType, handle.instance); return Boolean(state.resources && state.bindings && !state.error); },
        update(handle: ResidentHandle, resource: StreamResource) { handle.resource = resource; },
        transfer(handle: ResidentHandle) { const component = handle.resource.component ? authors?.current(handle.resource.component.id) : undefined; if (lifetime.signal.aborted || releases.has(handle) || !component || authors?.managed(component) || component.name !== handle.name || component.type !== handle.resource.componentType || String(component.config.url || '') !== handle.resource.resourceUrl) return false; handles.delete(handle); byInstance.delete(handle.instance); return true; },
        load(id: string, resource: StreamResource, signal: AbortSignal): Promise<ResidentHandle> {
            const name = resource.component?.name || '__w3d_chunk__' + JSON.stringify(id);
            const combined = AbortSignal.any([signal, lifetime.signal]);
            const previous = loading.get(name) || Promise.resolve();
            const work = previous.catch(() => {}).then(() => load(id, resource, combined)).finally(() => { if (loading.get(name) === work) loading.delete(name); });
            loading.set(name, work);
            return work;
        },
        visible(handle: ResidentHandle, visible: boolean) {
            const { resource, instance } = handle;
            const component = resource.component ?? manifestResourceComponent(resource);
            const value = visible && (!visibleInScene || visibleInScene(component));
            // 分块加载时 setVisible(false) 也会隐藏模型本体。按实例状态恢复，保留治理层对外层节点的距离裁剪。
            if (instance.visible === value) return;
            instance.setVisible(value, { emit: false });
            if (value && resource.componentType === 'ModelLoader' && component.config.colliderOnly) {
                const model = (instance as unknown as ModelLoader).model;
                if (model) model.visible = false;
            }
            scene.getRuntimeService('render').invalidate('manifest-residency');
        },
        stats: residentStats,
        describe(handle: ResidentHandle, measurements = new ModelMeasurements()) {
            const visible = handle.instance.componentScene.visible;
            if (handle.resource.componentType !== 'ModelLoader') return { vertices: handle.resource.stats.vertices, meshCount: handle.resource.stats.meshCount, activeMeshCount: visible ? handle.resource.stats.meshCount : 0, boundsMaxDim: handle.resource.stats.boundsMaxDim, center: [...handle.resource.center], visible };
            const { geometry, bounds, meshes } = measurements.read(handle.instance as unknown as ModelLoader);
            return { vertices: geometry?.vertices || 0, meshCount: meshes.length, activeMeshCount: visible ? meshes.filter(mesh => mesh.visible).length : 0, boundsMaxDim: bounds?.maxDim || 0, center: bounds?.center || [...handle.resource.center], visible };
        },
        release,
        dispose() {
            if (disposal) return disposal;
            lifetime.abort();
            disposal = Promise.allSettled([...loading.values(), ...[...handles].map(release)]).then(() => undefined);
            return disposal;
        }
    };
}
