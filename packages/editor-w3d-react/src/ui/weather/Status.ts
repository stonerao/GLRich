import { useEffect, useRef, useState } from 'react';
import type { Config } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export interface WeatherInstance { getVisualState(): Config; on(event: string, listener: () => void): void; off(event: string, listener: () => void): void }
export function useWeatherStatus(runtime: W3DRuntime | null, name: string): Config {
    const [status, setStatus] = useState<Config>({}), owner = useRef(runtime); owner.current = runtime;
    useEffect(() => {
        let active = true, instance: WeatherInstance | null = null;
        const refresh = () => { if (active && owner.current === runtime) { const next = instance?.getVisualState() || {}; setStatus(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next); } };
        const connect = () => {
            if (!active || owner.current !== runtime) return;
            const found = runtime?.getScene()?.componentManager.get(name) as unknown as WeatherInstance | null;
            if (found !== instance) { instance?.off('visualStateChanged', refresh); instance = found; instance?.on('visualStateChanged', refresh); }
            refresh();
        };
        connect(); const unsubscribe = runtime?.getScene()?.getRuntimeService('readiness').subscribe((state: { renderReady: boolean }) => { if (state.renderReady) connect(); });
        void runtime?.ready.then(connect).catch(() => {});
        return () => { active = false; unsubscribe?.(); instance?.off('visualStateChanged', refresh); };
    }, [runtime, name]);
    return status;
}
