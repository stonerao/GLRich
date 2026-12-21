export function createCanvasClock(onChange: () => void, onError: (error: unknown) => void) {
    const frames = new Map<number, FrameRequestCallback>(), intervals = new Map<number, { callback: () => void; period: number; next: number }>();
    let serial = 0, enabled = false, disposed = false, elapsed = 0, started = 0, frame: number | undefined, timer: ReturnType<typeof setTimeout> | undefined;
    const now = () => elapsed + (enabled ? performance.now() - started : 0);
    const disarm = () => { if (frame !== undefined) cancelAnimationFrame(frame); clearTimeout(timer); frame = undefined; timer = undefined; };
    const arm = () => {
        if (disposed || !enabled || frame !== undefined || timer !== undefined) return;
        if (frames.size) frame = requestAnimationFrame(run);
        else if (intervals.size) timer = setTimeout(() => run(), Math.max(0, Math.min(...[...intervals.values()].map(interval => interval.next)) - now()));
    };
    const run = () => {
        frame = undefined; timer = undefined; if (!enabled || disposed) return;
        const time = now(), pending = [...frames.values()]; frames.clear();
        try {
            for (const callback of pending) callback(time);
            for (const interval of [...intervals.values()]) if (interval.next <= time) { interval.next = time + interval.period; interval.callback(); onChange(); }
        } catch (error) { setEnabled(false); onError(error); }
        arm();
    };
    const setEnabled = (next: boolean) => {
        if (disposed || enabled === next) return;
        if (enabled) elapsed = now(); enabled = next; started = performance.now(); disarm(); arm();
    };
    return {
        now, setEnabled,
        request(callback: FrameRequestCallback) { if (disposed) return -1; const id = ++serial; frames.set(id, callback); if (timer !== undefined) { clearTimeout(timer); timer = undefined; } arm(); return id; },
        cancel(id: number) { frames.delete(id); if (!frames.size) { disarm(); arm(); } },
        interval(callback: () => void, period: number) { if (disposed) return -1; const id = ++serial, duration = Math.max(1, period); intervals.set(id, { callback, period: duration, next: now() + duration }); disarm(); arm(); return id; },
        clearInterval(id: number | null) { if (id !== null) intervals.delete(id); disarm(); arm(); },
        dispose() { if (disposed) return; disarm(); frames.clear(); intervals.clear(); disposed = true; enabled = false; },
        pending: () => ({ frames: frames.size, intervals: intervals.size, enabled, disposed })
    };
}
