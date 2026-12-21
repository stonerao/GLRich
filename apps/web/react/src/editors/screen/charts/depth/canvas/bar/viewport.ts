import { hasCustomGapValue, parseBarGap, parseBarThickness } from './utils';

export interface BarViewportSize { width: number; height: number }
export interface BarPadding { left: number; top: number; right: number; bottom: number }
export function fixedBarViewport(size: BarViewportSize, padding: BarPadding, count: number, metrics: number, config: { direction?: string; barWidth?: unknown; barGap?: unknown; categoryGap?: unknown }) {
    const horizontal = config.direction === 'horizontal';
    const available = Math.max(0, horizontal ? size.height - padding.top - padding.bottom : size.width - padding.left - padding.right);
    const thickness = parseBarThickness(config.barWidth, available, 20);
    const gap = hasCustomGapValue(config.barGap) ? parseBarGap(config.barGap, thickness, available, thickness * 0.4) : typeof config.categoryGap === 'number' ? config.categoryGap : 30;
    const group = thickness * metrics + thickness * 0.2 * Math.max(0, metrics - 1);
    const needed = group * count + gap * Math.max(0, count - 1);
    return {
        width: horizontal ? size.width : Math.ceil(Math.max(size.width, padding.left + needed + padding.right)),
        height: horizontal ? Math.ceil(Math.max(size.height, padding.top + needed + padding.bottom)) : size.height,
        thickness, gap
    };
}
export function barPointer(host: HTMLDivElement, event: MouseEvent) {
    const rect = host.getBoundingClientRect();
    return {
        x: (event.clientX - rect.left) * (host.offsetWidth || host.clientWidth) / rect.width - (host.clientLeft || 0) + (host.scrollLeft || 0),
        y: (event.clientY - rect.top) * (host.offsetHeight || host.clientHeight) / rect.height - (host.clientTop || 0) + (host.scrollTop || 0)
    };
}
