import { useEffect, useRef, useState, type RefObject } from 'react';
import type { W3DViewerHandle, W3DViewerProps } from '@w3d/editor-w3d-react';
import { record, type DataRecord } from '@w3d/screen-core';

export type SceneRuntime = NonNullable<Parameters<NonNullable<W3DViewerProps['onRuntime']>>[0]>;
const empty: DataRecord[] = [];
const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

export function runtimeLayerCatalog(runtime: SceneRuntime): DataRecord[] | null {
    const scene = runtime.getScene(); if (!scene) return null;
    const manager = scene.componentManager, readiness = scene.getRuntimeService('readiness'), snapshot = record(readiness?.getSnapshot());
    const types = new Map((Array.isArray(snapshot.components) ? snapshot.components : []).map(record).map(item => [text(item.ref), text(item.type)]));
    const instances = new Set<object>(), result: DataRecord[] = [];
    for (const collection of [manager.components, manager.pendingComponents]) {
        for (const [name, instance] of collection || []) {
            if (!instance || instances.has(instance)) continue;
            instances.add(instance);
            const item = record(instance), config = record(item.config), registered = [...manager.registry].filter(([, constructor]) => constructor === instance.constructor);
            result.push({ name: text(name), componentId: text(config.id), componentName: text(config.name || item.name || name), componentType: types.get(text(name)) || (registered.length === 1 ? text(registered[0][0]) : '') });
        }
    }
    return result.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

export function useLiveLayerCatalog(runtime: SceneRuntime | null, source: unknown, viewer: RefObject<W3DViewerHandle | null>, enabled: boolean, viewerKey: string) {
    const project = useRef<DataRecord | null>(null), refresh = useRef<(candidate?: SceneRuntime) => void>(() => {});
    const [catalog, setCatalog] = useState<{ runtime: SceneRuntime; source: unknown; viewerKey: string; signature: string; entries: DataRecord[] } | null>(null);
    useEffect(() => {
        if (!runtime || !enabled) return;
        const scene = runtime.getScene(); if (!scene) return;
        let active = true, armed = false, queued = false;
        const read = (candidate = runtime) => {
            if (!active || candidate !== runtime || runtime.getScene() !== scene) return;
            if (!armed) {
                if (!project.current || viewer.current?.isProjectReady(project.current) !== true) return;
                armed = true;
            }
            const entries = runtimeLayerCatalog(runtime); if (!entries) return;
            const signature = JSON.stringify(entries);
            setCatalog(previous => previous?.runtime === runtime && previous.source === source && previous.viewerKey === viewerKey && previous.signature === signature ? previous : { runtime, source, viewerKey, signature, entries });
        };
        const schedule = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; read(); }); };
        refresh.current = read;
        const off = scene.getRuntimeService('readiness')?.subscribe(schedule);
        void runtime.ready.then(schedule, () => {});
        schedule();
        return () => { active = false; off?.(); if (refresh.current === read) refresh.current = () => {}; };
    }, [runtime, source, viewer, enabled, viewerKey]);
    return { project, refresh, entries: !enabled ? empty : catalog?.runtime === runtime && catalog.source === source && catalog.viewerKey === viewerKey ? catalog.entries : null };
}
