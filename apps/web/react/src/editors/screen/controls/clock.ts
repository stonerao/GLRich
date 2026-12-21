import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

const subscribeVisibility = (listener: () => void) => { document.addEventListener('visibilitychange', listener); return () => document.removeEventListener('visibilitychange', listener); };
export function usePageVisibility() { return useSyncExternalStore(subscribeVisibility, () => !document.hidden, () => false); }
export function useControlClock(enabled: boolean, milliseconds: number, advance: () => void) {
    const callback = useRef(advance); useLayoutEffect(() => { callback.current = advance; });
    useEffect(() => {
        if (!enabled) return;
        const timer = setInterval(() => callback.current(), milliseconds); return () => clearInterval(timer);
    }, [enabled, milliseconds]);
}
