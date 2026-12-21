import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useControlClock } from '../../controls/clock';

export function useCardPlayback({ length, count, page, loop, enabled, seconds, duration, identity }: { length: number; count: number; page: boolean; loop: boolean; enabled: boolean; seconds: number; duration: number; identity: unknown }) {
    const [motion, setMotion] = useState({ start: 0, target: 0, delta: 0, active: false }), [navigationLimit, setNavigationLimit] = useState(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null), frame = useRef<number | null>(null), epoch = useRef(0), lastPage = Math.max(0, Math.ceil(length / count) - 1) * count, limit = page ? lastPage : Math.max(0, length - count), upper = page ? lastPage : Math.max(limit, navigationLimit);
    const previousLength = useRef(length);
    const stop = useCallback(() => { if (timer.current !== null) clearTimeout(timer.current); if (frame.current !== null) cancelAnimationFrame(frame.current); timer.current = null; frame.current = null; }, []);
    useEffect(() => { epoch.current++; stop(); setMotion({ start: 0, target: 0, delta: 0, active: false }); setNavigationLimit(0); return () => { epoch.current++; stop(); }; }, [identity, count, loop, page, stop]);
    useLayoutEffect(() => {
        if (previousLength.current === length) return;
        previousLength.current = length; epoch.current++; stop();
        const nextLimit = Math.min(navigationLimit, lastPage), maximum = loop ? Math.max(0, length - 1) : Math.max(limit, nextLimit);
        setNavigationLimit(nextLimit);
        setMotion(current => { const target = length <= count ? 0 : Math.min(current.target, maximum); return { start: target, target, delta: 0, active: false }; });
    }, [length, count, loop, page, limit, lastPage, navigationLimit, stop]);
    const go = (target: number, direction: number, step: number) => {
        if (motion.delta || length <= count) return;
        const owner = ++epoch.current, next = loop ? (target % length + length) % length : Math.max(0, Math.min(upper, target)); if (next === motion.target) return;
        const distance = loop ? Math.min(step, length) : Math.abs(next - motion.target), delta = direction * distance;
        setMotion({ start: direction > 0 ? motion.target : next, target: next, delta, active: false });
        frame.current = requestAnimationFrame(() => { if (owner === epoch.current) setMotion(value => ({ ...value, active: true })); });
        timer.current = setTimeout(() => { if (owner === epoch.current) { stop(); setMotion({ start: next, target: next, delta: 0, active: false }); } }, Math.max(0, duration));
    };
    useControlClock(enabled && length > count && (loop || motion.target < upper), Math.max(0.05, seconds) * 1000, () => go(motion.target + (page ? count : 1), 1, page ? count : 1));
    const move = (direction: number) => go(motion.target + direction * (page ? count : 1), direction, page ? count : 1);
    const shift = motion.delta > 0 ? motion.active ? -motion.delta : 0 : motion.active ? 0 : motion.delta;
    return { ...motion, shift, canPrevious: length > count && (loop || motion.target > 0), canNext: length > count && (loop || motion.target < upper), previous: () => move(-1), next: () => move(1), toPage: (value: number) => { if (motion.delta || !length) return; stop(); const target = loop ? value * count % length : Math.min(lastPage, value * count); setNavigationLimit(target); setMotion({ start: target, target, delta: 0, active: false }); } };
}
