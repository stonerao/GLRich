import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useDepthVisibility } from '../charts/depth/visibility';

export function useDecorMotion(
    host: RefObject<HTMLDivElement | null>,
    enabled: boolean,
    signature: string,
    stillTime: number
) {
    const visibility = useDepthVisibility(host),
        active = enabled && visibility.visible && !visibility.reducedMotion;
    const initialized = useRef(new WeakSet<SVGSVGElement>());
    useLayoutEffect(() => {
        const elements = [...(host.current?.querySelectorAll('svg') || [])];
        for (const svg of elements) {
            if (!initialized.current.has(svg)) {
                if (!active) {
                    svg.pauseAnimations?.();
                    svg.setCurrentTime?.(stillTime);
                }
                initialized.current.add(svg);
            }
            if (active) svg.unpauseAnimations?.();
            else svg.pauseAnimations?.();
        }
        return () => {
            for (const svg of elements) svg.pauseAnimations?.();
        };
    }, [host, active, signature, stillTime]);
    return active;
}
