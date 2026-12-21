import { useLayoutEffect, useState } from 'react';

export function useWallTick(enabled: boolean, period: number, until?: number | null) {
    const [now, setNow] = useState(Date.now);
    useLayoutEffect(() => {
        if (!enabled) return;
        let timer: number | undefined, active = true;
        const update = () => {
            if (!active) return;
            const current = Date.now(); setNow(current);
            if (until !== null && until !== undefined && current >= until) return;
            timer = window.setTimeout(update, until !== null && until !== undefined ? (until - current) % period || period : period - current % period);
        };
        update();
        return () => { active = false; window.clearTimeout(timer); };
    }, [enabled, period, until]);
    return now;
}
