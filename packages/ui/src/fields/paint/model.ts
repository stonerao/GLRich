import { parseCssGradient } from '../paint-value.js';

export type PaintRecord = Record<string, unknown>;
export const paintRecord = (value: unknown): PaintRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as PaintRecord : {};

export function paintState(value: unknown) {
    const gradient = paintRecord(typeof value === 'string' ? parseCssGradient(value) : value);
    const stops: unknown[] = Array.isArray(gradient.colorStops) ? gradient.colorStops : [];
    const mode = (gradient.type === 'linear' || gradient.type === 'radial') && stops.length > 0 ? gradient.type : 'solid';
    const angle = Number(gradient.angle ?? Math.atan2(Number(gradient.y2 ?? 1) - Number(gradient.y ?? 0), Number(gradient.x2 ?? 0) - Number(gradient.x ?? 0)) * 180 / Math.PI);
    return { gradient, stops, mode, angle };
}

export function changePaintType(value: unknown, next: string): unknown {
    const { gradient, stops, angle } = paintState(value);
    if (next === 'solid') return String(paintRecord(stops[0]).color || '#31c7d5');
    return {
        ...gradient,
        type: next,
        ...(next === 'linear' ? { angle, cssDirection: undefined, cssRadial: undefined } : { x: .5, y: .5, r: .5, ry: undefined, cssDirection: undefined, cssRadial: undefined }),
        colorStops: stops.length ? stops : [{ offset: 0, color: typeof value === 'string' ? value : '#31c7d5' }, { offset: 1, color: '#7697d7' }]
    };
}

export function paintPreview(value: unknown): string {
    if (typeof value === 'string') return value;
    const { gradient, stops, mode, angle } = paintState(value);
    const colors = stops.map(stop => `${paintRecord(stop).color} ${Number(paintRecord(stop).offset ?? 0) * 100}%`).join(', ');
    if (mode === 'linear') return `linear-gradient(${gradient.cssDirection || `${angle}deg`}, ${colors})`;
    if (mode === 'radial') {
        const radiusX = Number(gradient.r ?? .5) * 100, radiusY = Number(gradient.ry ?? gradient.r ?? .5) * 100;
        const auto = paintRecord(gradient.cssRadial), radius = auto.shape && auto.size ? `${auto.shape} ${auto.size}` : `ellipse ${radiusX}% ${radiusY}%`;
        return `radial-gradient(${radius} at ${Number(gradient.x ?? .5) * 100}% ${Number(gradient.y ?? .5) * 100}%, ${colors})`;
    }
    return 'transparent';
}
