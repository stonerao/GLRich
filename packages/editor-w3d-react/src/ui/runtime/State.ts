import { useEffect, useState } from 'react';
import type { W3DRuntime } from '../../runtime/scene.js';

export interface RuntimeEvents { on(event: string, handler: (payload: unknown) => void): unknown; off(event: string, handler: (payload: unknown) => void): unknown }
export function useRuntimeState<T extends RuntimeEvents, S>(runtime: W3DRuntime | null, name: string, events: readonly string[], read: (instance: T | null) => S): { instance: T | null; data: S } {
    const [state, setState] = useState<{ runtime: W3DRuntime | null; name: string; instance: T | null; data: S }>(() => ({ runtime, name, instance: null, data: read(null) }));
    useEffect(() => {
        let active = true, instance: T | null = null;
        const refresh = () => {
            if (!active) return;
            const data = read(instance);
            setState(previous => previous.runtime === runtime && previous.name === name && previous.instance === instance && JSON.stringify(previous.data) === JSON.stringify(data) ? previous : { runtime, name, instance, data });
        };
        const connect = () => {
            if (!active) return;
            const current = runtime?.getScene()?.componentManager.get(name) as unknown as T | null;
            if (current !== instance) { if (instance) for (const event of events) instance.off(event, refresh); instance = current; if (instance) for (const event of events) instance.on(event, refresh); }
            refresh();
        };
        connect(); const unsubscribe = runtime?.getScene()?.getRuntimeService('readiness').subscribe(connect);
        void runtime?.ready.then(connect).catch(() => {});
        return () => { active = false; unsubscribe?.(); if (instance) for (const event of events) instance.off(event, refresh); };
    }, [runtime, name, events, read]);
    return state.runtime === runtime && state.name === name ? { instance: state.instance, data: state.data } : { instance: null, data: read(null) };
}
