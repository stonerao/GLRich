import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScreenComponent } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { usePageControlContext } from '../../data/provider';
import { amapData, amapError, amapOptions } from './model';
import { createAmapMap, loadAmapSDK, type AmapLoader, type AmapSDK } from './runtime';

type MapHandle = ReturnType<typeof createAmapMap>;
interface MapState { owner: object; status: 'loading' | 'ready' | 'error'; error: string; skipped: number }
export function useAmap(component: ScreenComponent, interactive: boolean, load: AmapLoader = loadAmapSDK) {
    const host = useRef<HTMLDivElement>(null), context = usePageControlContext(), actor = readToken(), signature = JSON.stringify(component.option.mapOptions), [attempt, setAttempt] = useState(0);
    const owner = useMemo(() => ({}), [context?.scope, component.id, actor, signature, attempt]), options = useMemo(() => amapOptions(component), [signature]);
    const key = String(options.amapKey || '').trim(), data = useMemo(() => amapData(component), [component.option.dataset, component.request]);
    const [state, setState] = useState<MapState | null>(null), handle = useRef<{ owner: object; map: MapHandle } | null>(null), latest = useRef({ owner, data, interactive });
    latest.current = { owner, data, interactive };
    useEffect(() => {
        const target = host.current;
        if (!target || !key) return;
        let live = true, starting = false, sdk: AmapSDK | null = null, instance: MapHandle | null = null;
        const active = () => live && latest.current.owner === owner && readToken() === actor;
        const fail = (reason: unknown) => { if (active()) setState({ owner, status: 'error', error: amapError(reason, key), skipped: 0 }); };
        const initialize = () => {
            if (!active() || !sdk || instance || target.clientWidth <= 0 || target.clientHeight <= 0) return;
            try {
                instance = createAmapMap(sdk, target, options, () => { if (active()) setState(before => ({ owner, status: 'ready', error: '', skipped: before?.owner === owner ? before.skipped : 0 })); }, fail);
                handle.current = { owner, map: instance }; instance.interactive(latest.current.interactive);
                const skipped = instance.replace(latest.current.data);
                setState(before => active() ? { owner, status: before?.owner === owner ? before.status : 'loading', error: before?.owner === owner ? before.error : '', skipped } : before);
            } catch (reason) { fail(reason); }
        };
        const start = () => {
            if (!active()) return;
            if (sdk) { initialize(); return; }
            if (starting || target.clientWidth <= 0 || target.clientHeight <= 0) return;
            starting = true; setState({ owner, status: 'loading', error: '', skipped: 0 });
            void load(key).then(value => { if (active()) { sdk = value; initialize(); } }).catch(fail);
        };
        const observer = new ResizeObserver(start); observer.observe(target); start();
        return () => { live = false; observer.disconnect(); instance?.release(); if (handle.current?.owner === owner) handle.current = null; };
    }, [owner, options, key, actor, load]);
    useEffect(() => {
        const entry = handle.current;
        if (entry?.owner !== owner || readToken() !== actor) return;
        try { entry.map.interactive(interactive); const skipped = entry.map.replace(data); setState(before => before?.owner === owner ? { ...before, skipped } : before); }
        catch (reason) { setState({ owner, status: 'error', error: amapError(reason, key), skipped: 0 }); }
    }, [owner, actor, data, interactive, key]);
    const current = state?.owner === owner ? state : null;
    return { host, missingKey: !key, loading: !!key && (!current || current.status === 'loading'), error: current?.error || data.error, ready: current?.status === 'ready', skipped: current?.skipped || data.rejected, empty: !data.points.length && !data.error, retry: () => { if (latest.current.owner === owner && readToken() === actor) setAttempt(value => value + 1); } };
}
