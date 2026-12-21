import type { Scene, Component } from '@w3d/engine';
import { buildW3DRuntimeEventPayload, buildW3DComponentRuntimeEventPayload } from '@w3d/contracts';
import { asRecord, type Config, type W3DComponent } from '../core/index.js';
import type { Object3D } from 'three';

export interface RuntimeEventComponent { document: W3DComponent; instance: Component; pickable?: boolean }
export function bindRuntimeEvents(scene: Scene, components: () => RuntimeEventComponent[], emit: (payload: Config) => void) {
    const attached = new Map<Component, () => void>(), disposers: Array<() => void> = [];
    let disposed = false;
    const store = { get components() { return components().map(item => ({ ...item.document, instance: item.instance })); }, getComponentById(id: string) { const matches = this.components.filter(item => item.id === id); return matches.length === 1 ? matches[0] : undefined; } };
    for (const type of ['click', 'dblclick', 'mouseenter', 'mouseleave']) {
        const handler = (data: unknown) => {
            const current = components(), hit = (data && typeof data === 'object' ? (data as Config).object : null) as Object3D | null;
            let object = hit, entry: RuntimeEventComponent | undefined;
            while (object && !entry) { const node = object; entry = current.find(item => item.instance.componentScene === node); object = object.parent; }
            if (entry?.pickable === false) return;
            const source = entry;
            // SDK 已转发的命中对象保持原路径；普通几何体补齐到所属组件的单次转发。
            if (source && hit && !hit.userData.eventEmitter) source.instance.emit(type, data);
            const eventData = source ? { ...asRecord(data), current: { ...asRecord(asRecord(data).current), componentId: source.document.id } } : data ?? {};
            emit(buildW3DRuntimeEventPayload(eventData, type, { ...store, getComponentById: (id: string) => source?.document.id === id ? { ...source.document, instance: source.instance } : store.getComponentById(id) }));
        };
        scene.eventSystem.on(type, handler); disposers.push(() => scene.eventSystem.off(type, handler));
    }
    return {
        sync() {
            if (disposed) return;
            const current = components();
            const present = new Set(current.map(item => item.instance));
            for (const [instance, dispose] of attached) if (!present.has(instance)) { dispose(); attached.delete(instance); }
            for (const { document, instance } of current) {
                if (attached.has(instance)) continue;
                const currentDocument = () => components().find(item => item.instance === instance)?.document || document;
                const selection = (data: unknown) => { if (components().find(item => item.instance === instance)?.pickable !== false) emit(buildW3DComponentRuntimeEventPayload(currentDocument(), data ?? {}, 'w3dSelect')); };
                const click = (data: unknown) => { if (components().find(item => item.instance === instance)?.pickable === false) return; const current = currentDocument(), input = data && typeof data === 'object' ? data as Config : {}, rows = current.config.instancesData, row = Array.isArray(rows) ? rows[Number(input.index)] : undefined; emit(buildW3DComponentRuntimeEventPayload(current, { ...input, data: row?.data || row }, 'w3dClick')); };
                instance.on('selectionChange', selection); if (document.type === 'InstancedModel') instance.on('instanceClick', click);
                attached.set(instance, () => { instance.off('selectionChange', selection); if (document.type === 'InstancedModel') instance.off('instanceClick', click); });
            }
        },
        dispose() { disposed = true; disposers.forEach(dispose => dispose()); attached.forEach(dispose => dispose()); attached.clear(); }
    };
}
