import { record } from '@w3d/screen-core';
import { parseColorValue } from '../../depth/canvas/colorTypes';

export function cloudPaint(context: CanvasRenderingContext2D, input: unknown, bounds: { x: number; y: number; width: number; height: number }): string | CanvasGradient {
    const color = parseColorValue(input);
    if (typeof color === 'string') return color;
    if (!color?.colorStops.length) return '#31c7d5';
    const global = record(color).global === true;
    const x = (value: number) => global ? value : bounds.x + bounds.width * value;
    const y = (value: number) => global ? value : bounds.y + bounds.height * value;
    try {
        let gradient: CanvasGradient;
        if (color.type === 'radial') {
            const cx = x(Number(color.x ?? .5)), cy = y(Number(color.y ?? .5)), radius = Number(color.r ?? .5) * (global ? 1 : Math.max(bounds.width, bounds.height));
            gradient = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
        } else {
            const angle = color.angle === undefined ? null : Number(color.angle) * Math.PI / 180;
            const dx = angle === null ? null : Math.cos(angle) / 2, dy = angle === null ? null : Math.sin(angle) / 2;
            gradient = context.createLinearGradient(x(dx === null ? Number(color.x ?? 0) : .5 - dx), y(dy === null ? Number(color.y ?? 0) : .5 - dy),
                x(dx === null ? Number(record(color).x2 ?? 1) : .5 + dx), y(dy === null ? Number(record(color).y2 ?? 0) : .5 + dy));
        }
        color.colorStops.forEach(stop => gradient.addColorStop(stop.offset, stop.color));
        return gradient;
    } catch { return color.colorStops[0]?.color || '#31c7d5'; }
}
