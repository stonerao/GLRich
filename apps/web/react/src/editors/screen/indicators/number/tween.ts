import { useEffect, useRef, useState } from 'react';
import { createCanvasClock } from '../../charts/depth/canvas/clock';

export function useNumberTween(
    target: number | null,
    from: number,
    duration: number,
    animate: boolean,
    active: boolean
) {
    const [value, setValue] = useState(() =>
            animate && target !== null && duration > 0 ? from : target
        ),
        current = useRef(value),
        previous = useRef({ from, seen: false });
    const clock = useRef<ReturnType<typeof createCanvasClock> | null>(null);
    useEffect(() => {
        const owned = createCanvasClock(
            () => {},
            () => {}
        );
        clock.current = owned;
        return () => {
            owned.dispose();
            if (clock.current === owned) clock.current = null;
        };
    }, []);
    useEffect(() => {
        const owned = clock.current;
        if (!owned) return;
        const initial =
            !previous.current.seen || previous.current.from !== from
                ? from
                : (current.current ?? from);
        previous.current = { from, seen: true };
        const update = (next: number | null) => {
            current.current = next;
            setValue(next);
        };
        if (target === null || !animate || duration <= 0 || initial === target) {
            update(target);
            return;
        }
        const started = owned.now();
        let ticket = -1;
        const tick = (time: number) => {
            const progress = Math.min(1, (time - started) / duration);
            update(initial + (target - initial) * (1 - (1 - progress) ** 3));
            if (progress < 1) ticket = owned.request(tick);
        };
        update(initial);
        ticket = owned.request(tick);
        return () => owned.cancel(ticket);
    }, [target, from, duration, animate]);
    useEffect(() => {
        clock.current?.setEnabled(active && animate);
    }, [active, animate]);
    return animate ? value : target;
}
