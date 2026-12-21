import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePageVisibility } from '../controls/clock';

export function useTableViewport(height: number) {
    const body = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), [size, setSize] = useState(height), [onScreen, setOnScreen] = useState(true), visible = usePageVisibility();
    useLayoutEffect(() => {
        const target = body.current; if (!target) return;
        const measure = () => setSize(target.clientHeight || height), observer = new ResizeObserver(measure); observer.observe(target); measure(); return () => observer.disconnect();
    }, [height]);
    useEffect(() => { const target = root.current; if (!target) return; const observer = new IntersectionObserver(entries => setOnScreen(entries.some(entry => entry.isIntersecting))); observer.observe(target); return () => observer.disconnect(); }, []);
    return { body, root, height: size, visible: visible && onScreen };
}
export function useTableStep({ length, count, seconds, page, enabled, loop = true, identity }: { length: number; count: number; seconds: number; page: boolean; enabled: boolean; loop?: boolean; identity: unknown }) {
    const [index, setIndex] = useState(0), [moving, setMoving] = useState(false), [paused, setPaused] = useState(false), [hovered, setHovered] = useState(false), visible = usePageVisibility(), limit = Math.max(0, length - count), current = length <= count ? 0 : Math.min(index, loop ? length - 1 : limit);
    useLayoutEffect(() => { setIndex(0); setMoving(false); }, [identity]);
    useLayoutEffect(() => { setIndex(value => length <= count ? 0 : Math.min(value, loop ? length - 1 : limit)); setMoving(false); }, [length, count, loop, limit]);
    const move = (direction: number, byPage = page) => setIndex(previous => { const next = previous + direction * (byPage ? count : 1); return loop ? (next % length + length) % length : Math.max(0, Math.min(limit, next)); });
    useEffect(() => {
        setMoving(false);
        if (!enabled || !visible || paused || hovered || length <= count || !loop && current >= limit) return;
        let finish: ReturnType<typeof setTimeout> | undefined, busy = false;
        const interval = setInterval(() => {
            if (busy) return;
            busy = true; setMoving(true);
            finish = setTimeout(() => { move(1); busy = false; setMoving(false); }, 300);
        }, Math.max(0.05, seconds) * 1000);
        return () => { clearInterval(interval); clearTimeout(finish); };
    }, [enabled, visible, paused, hovered, length, count, page, seconds, identity, loop, loop ? 0 : current]);
    return { index: current, moving, paused, setPaused, setHovered, previous: () => { if (length > count) move(-1); }, next: () => { if (length > count) move(1); }, toPage: (page: number) => setIndex(Math.min(loop ? length - 1 : limit, Math.max(0, page * count))), canPrevious: length > count && (loop || current > 0), canNext: length > count && (loop || current < limit) };
}
export function useContinuousScroll(enabled: boolean, seconds: number, rowHeight: number, length: number, direction: string, advance: (pixels: number) => void) {
    const callback = useRef(advance); useLayoutEffect(() => { callback.current = advance; });
    useEffect(() => {
        if (!enabled || !length) return;
        let frame = 0, previous: number | null = null;
        const tick = (now: number) => { if (previous !== null) callback.current((now - previous) / 1000 * rowHeight / Math.max(0.05, seconds) * (direction === 'down' ? -1 : 1)); previous = now; frame = requestAnimationFrame(tick); };
        frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
    }, [enabled, seconds, rowHeight, length, direction]);
}

export function usePagedScroll({ enabled, seconds, rowHeight, length, direction, pageRows, identity, mode, advance }: {
    enabled: boolean; seconds: number; rowHeight: number; length: number; direction: string; pageRows: number; identity: string; mode: string;
    advance: (pixels: number, complete: boolean) => void;
}) {
    const callback = useRef(advance), progress = useRef({ waiting: 0, moving: 0 });
    useLayoutEffect(() => { callback.current = advance; });
    useLayoutEffect(() => { progress.current = { waiting: 0, moving: 0 }; }, [seconds, rowHeight, length, direction, pageRows, identity, mode]);
    useEffect(() => {
        if (!enabled || !length) return;
        let frame = 0, previous: number | null = null;
        const interval = Math.max(0.05, seconds) * 1000, duration = 300, distance = rowHeight * pageRows * (direction === 'down' ? -1 : 1);
        const tick = (now: number) => {
            if (previous !== null) {
                let remaining = Math.min(1000, Math.max(0, now - previous));
                while (remaining > 0) {
                    const state = progress.current;
                    if (state.waiting < interval) {
                        const elapsed = Math.min(remaining, interval - state.waiting);
                        state.waiting += elapsed; remaining -= elapsed;
                    } else {
                        const elapsed = Math.min(remaining, duration - state.moving);
                        state.moving += elapsed; remaining -= elapsed;
                        const complete = state.moving >= duration;
                        callback.current(distance * elapsed / duration, complete);
                        if (complete) progress.current = { waiting: 0, moving: 0 };
                    }
                }
            }
            previous = now; frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
    }, [enabled, seconds, rowHeight, length, direction, pageRows, identity]);
    return () => { progress.current = { waiting: 0, moving: 0 }; };
}
