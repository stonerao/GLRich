import { useId, useLayoutEffect, useRef } from 'react';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import type { ScreenRendererProps } from '../../types';
import { clock } from './defaults';
import { clockHands } from './format';
import { useWallTick } from './tick';
import './styles.css';

export function ClockRenderer({ component, editing }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component), option = { ...clock, ...component.option };
    const enabled = !editing && events.enabled && visibility.visible, animate = enabled && !visibility.reducedMotion;
    const now = useWallTick(enabled, animate ? 60000 : 1000), hands = clockHands(new Date(now)), id = 'screen-clock-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
    useLayoutEffect(() => {
        const element = svg.current; if (!element) return;
        element.pauseAnimations?.(); element.setCurrentTime?.(0);
        if (animate) element.unpauseAnimations?.();
        return () => element.pauseAnimations?.();
    }, [animate, now]);
    return <div ref={host} className="screen-clock-host" data-clock-time={now} data-clock-motion={animate ? 'animate' : 'static'}><svg ref={svg} className="screen-clock" viewBox="0 0 200 200" role="img" aria-label={component.chartConfig?.title || '时钟'}>
        <defs><filter id={id} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" /><feOffset in="blur" dx="2.5" dy="2.5" /></filter></defs>
        <circle fill="rgba(0,0,0,0.1)" cx="100" cy="100" r="87" filter={'url(#' + id + ')'} />
        <circle cx="100" cy="100" r="80" fill={option.bgColor} stroke={option.borderColor} strokeWidth={option.border} />
        {hands.map((hand, index) => <line key={index} x1="100" y1="100" x2="100" y2={hand.end} stroke={option.color} strokeWidth={hand.width} transform={`rotate(${hand.angle} 100 100)`} data-clock-hand={index}>
            {animate && <animateTransform attributeName="transform" type="rotate" dur={hand.seconds + 's'} repeatCount="indefinite" from={hand.angle + ' 100 100'} to={hand.angle + 360 + ' 100 100'} />}
        </line>)}
        <circle cx="100" cy="100" r="3" fill="#128a86" stroke="#c1efed" strokeWidth="2" />
        {Array.from({ length: 12 }, (_, index) => <line key={index} x1="100" y1="30" x2="100" y2="40" stroke={option.color} transform={`rotate(${(index + 1) * 30} 100 100)`} />)}
    </svg></div>;
}
