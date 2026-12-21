import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { usePageVisibility } from '../../controls/clock';
import { insightStyle } from './themes';
import type { AnalysisOption } from './types';

export function AnalysisFrame({ option, subtitle, toolbar, footer, bodyRef, minimumBodyHeight, minimumBodyWidth, initialBodyCenterY, children }: {
    option: Pick<AnalysisOption, 'heading' | 'themePreset' | 'density'>; subtitle?: ReactNode; toolbar?: ReactNode; footer?: ReactNode; bodyRef?: RefObject<HTMLDivElement | null>; minimumBodyHeight?: number; minimumBodyWidth?: number; initialBodyCenterY?: number; children: ReactNode;
}) {
    const scrollable = minimumBodyHeight !== undefined || minimumBodyWidth !== undefined;
    const frame = useRef<HTMLElement>(null);
    useEffect(() => {
        const element = frame.current, body = element?.querySelector<HTMLElement>('.chart-analysis-body');
        if (!element || !body || initialBodyCenterY === undefined) return;
        let pendingFrame = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(pendingFrame);
            pendingFrame = requestAnimationFrame(() => {
                const bounds = element.getBoundingClientRect(), scale = bounds.height / element.offsetHeight;
                const center = (body.getBoundingClientRect().top - bounds.top) / scale + initialBodyCenterY;
                if (center < 0 || center > element.clientHeight) element.scrollTop += center - element.clientHeight / 2;
            });
        });
        observer.observe(element);
        return () => { observer.disconnect(); cancelAnimationFrame(pendingFrame); };
    }, [initialBodyCenterY]);
    return <section ref={frame} className={'chart-period chart-analysis' + (scrollable ? ' chart-analysis-scrollable' : '')} style={insightStyle(option.themePreset, option.density) as CSSProperties} aria-label={option.heading} tabIndex={scrollable ? 0 : undefined}>
        <header className="chart-period-header"><h3 title={option.heading}>{option.heading}</h3><span>{subtitle}</span></header>
        {toolbar && <div className="chart-analysis-toolbar" data-runtime-control>{toolbar}</div>}
        <div ref={bodyRef} className="chart-analysis-body" style={scrollable ? { minHeight: minimumBodyHeight, minWidth: minimumBodyWidth, flexShrink: 0 } : undefined}>{children}</div>
        {footer && <footer className="chart-analysis-toolbar" data-runtime-control>{footer}</footer>}
    </section>;
}
export function useAnalysisSize(width: number, height: number) {
    const body = useRef<HTMLDivElement>(null), [size, setSize] = useState({ width, height });
    useEffect(() => {
        if (!body.current) return;
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            if (width > 0 && height > 0) setSize(before => before.width === width && before.height === height ? before : { width, height });
        }); observer.observe(body.current); return () => observer.disconnect();
    }, []);
    return { body, ...size };
}
export function useAnalysisStale(option: Pick<AnalysisOption, 'dataMode' | 'updatedAt' | 'staleAfterSeconds'>, interval = 30000) {
    const [now, setNow] = useState(Date.now), visible = usePageVisibility();
    useEffect(() => {
        if (!visible || option.dataMode !== 'bound' || option.staleAfterSeconds <= 0) return;
        setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(timer);
    }, [visible, option.dataMode, option.updatedAt, option.staleAfterSeconds, interval]);
    return option.dataMode === 'bound' && option.staleAfterSeconds > 0 && Boolean(option.updatedAt) && now - Date.parse(option.updatedAt) > option.staleAfterSeconds * 1000;
}
