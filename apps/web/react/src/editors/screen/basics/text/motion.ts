import { useLayoutEffect, useState, type RefObject } from 'react';
import { useDepthVisibility } from '../../charts/depth/visibility';
import { useComponentEvent } from '../../data/provider';
import type { ScreenRendererProps } from '../../types';

export function textMotionPeriod(distance: number, speed: number) {
    return speed > 0 ? Math.max(0, distance) / speed : 0;
}
export function useTextMotion(
    host: RefObject<HTMLElement | null>,
    props: ScreenRendererProps,
    requested: boolean
) {
    const visibility = useDepthVisibility(host),
        events = useComponentEvent(props.component),
        available =
            !props.dataState?.remote || (!props.dataState.loading && !props.dataState.error);
    const animate =
        requested && available && !props.editing && events.enabled && !visibility.reducedMotion;
    return { animate, play: animate && visibility.visible ? 'running' : 'paused' };
}
export function useTextSize(
    host: RefObject<HTMLElement | null>,
    content: RefObject<HTMLElement | null>,
    text: string
) {
    const [size, setSize] = useState({ width: 0, height: 0, textWidth: 0, textHeight: 0 });
    useLayoutEffect(() => {
        const outer = host.current,
            inner = content.current;
        if (!outer || !inner) return;
        const measure = () => {
            const next = {
                width: outer.clientWidth,
                height: outer.clientHeight,
                textWidth: inner.scrollWidth,
                textHeight: inner.offsetHeight
            };
            setSize((previous) =>
                Object.keys(next).every(
                    (key) => next[key as keyof typeof next] === previous[key as keyof typeof next]
                )
                    ? previous
                    : next
            );
        };
        const observer = new ResizeObserver(measure);
        observer.observe(outer);
        observer.observe(inner);
        measure();
        return () => observer.disconnect();
    }, [host, content, text]);
    return size;
}
