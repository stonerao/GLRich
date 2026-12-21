import { color as echartsColor, graphic } from 'echarts/core';
import { getColorCssValue as atomicCss, parseColorValue as parseAtomicPaint } from '@w3d/ui/paint-value';
import { linearCanvasGradient } from './linear';
import { radialCanvasPaint } from './radial';
import { conicCanvasPaint, readConicPaint } from './conic';
export type { GradientColor, ColorValue } from './colorTypes';
export { isGradientColor, getColorCssValue, getGradientStartColor, getGradientEndColor, createGradientColor, parseColorValue } from './colorTypes';
import { type ColorValue, isGradientColor } from './colorTypes';
export function readCanvasColor(color: ColorValue): ColorValue {
    return typeof color === 'string' && /^(linear|radial)-gradient\(/i.test(color.trim()) ? parseAtomicPaint(color) : color;
}
function angleToEChartsCoords(angle: number): {
    x: number;
    y: number;
    x2: number;
    y2: number;
} {
    const rad = (angle * Math.PI) / 180;
    return {
        x: 0.5 - Math.cos(rad) * 0.5,
        y: 0.5 - Math.sin(rad) * 0.5,
        x2: 0.5 + Math.cos(rad) * 0.5,
        y2: 0.5 + Math.sin(rad) * 0.5
    };
}
export function toEChartsGradient(color: ColorValue): any {
    if (!color)
        return undefined;
    if (typeof color === 'string')
        return color;
    if (isGradientColor(color) && color.type === 'linear') {
        const { x, y, x2, y2 } = angleToEChartsCoords(color.angle || 90);
        return new graphic.LinearGradient(x, y, x2, y2, color.colorStops);
    }
    if (isGradientColor(color) && color.colorStops.length > 0) {
        return color.colorStops[0].color;
    }
    return undefined;
}
export function toEChartsColors(colors: ColorValue[]): any[] {
    return colors.map(toEChartsGradient);
}
export function toCanvasGradient(ctx: CanvasRenderingContext2D, color: ColorValue, bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
}): string | CanvasGradient | CanvasPattern {
    const conic = readConicPaint(color);
    if (conic) return conicCanvasPaint(ctx, conic, bounds);
    const cssLinear = typeof color === 'string' && /^linear-gradient\(/i.test(color.trim());
    color = readCanvasColor(color);
    if (!color)
        return '#1890ff';
    if (typeof color === 'string')
        return color;
    if (isGradientColor(color) && color.type === 'radial' && color.colorStops.length > 0)
        return radialCanvasPaint(ctx, color, bounds);
    if (isGradientColor(color) && color.type === 'linear') {
        const angle = (color.angle || 90) * Math.PI / 180;
        const cx = bounds.x + bounds.width / 2;
        const cy = bounds.y + bounds.height / 2;
        const length = Math.max(bounds.width, bounds.height);
        const x1 = cx - Math.cos(angle) * length / 2;
        const y1 = cy - Math.sin(angle) * length / 2;
        const x2 = cx + Math.cos(angle) * length / 2;
        const y2 = cy + Math.sin(angle) * length / 2;
        try {
            if (cssLinear) return linearCanvasGradient(ctx, color, bounds);
            const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
            color.colorStops.forEach(stop => {
                gradient.addColorStop(stop.offset, stop.color);
            });
            return gradient;
        }
        catch {
            return color.colorStops[0]?.color || '#1890ff';
        }
    }
    if (isGradientColor(color) && color.colorStops.length > 0) {
        return color.colorStops[0].color;
    }
    return '#1890ff';
}
export function adjustBrightness(color: string, factor: number): string {
    const rgba = echartsColor.parse(color);
    if (!rgba) return color;
    const channel = (value: number) => Math.min(255, Math.max(0, Math.round(value * factor)));
    return `rgba(${channel(rgba[0])}, ${channel(rgba[1])}, ${channel(rgba[2])}, ${rgba[3]})`;
}
export function adjustGradientBrightness(color: ColorValue, factor: number): ColorValue {
    const conic = readConicPaint(color);
    if (conic) return `conic-gradient(from ${conic.angle}deg at ${conic.x * 100}% ${conic.y * 100}%, ${conic.colorStops.map(stop => `${adjustBrightness(stop.color, factor)} ${stop.offset * 100}%`).join(', ')})`;
    const cssLinear = typeof color === 'string' && /^linear-gradient\(/i.test(color.trim());
    color = readCanvasColor(color);
    if (!color)
        return color;
    if (typeof color === 'string')
        return adjustBrightness(color, factor);
    if (isGradientColor(color)) {
        const adjusted = {
            ...color,
            colorStops: color.colorStops.map(stop => ({
                ...stop,
                color: adjustBrightness(stop.color, factor)
            }))
        };
        return cssLinear ? atomicCss(adjusted) : adjusted;
    }
    return color;
}
export function getPrimaryColor(color: ColorValue, fallback = '#1890ff'): string {
    const conic = readConicPaint(color);
    if (conic) return conic.colorStops[0]?.color || fallback;
    color = readCanvasColor(color);
    if (!color)
        return fallback;
    if (typeof color === 'string')
        return color;
    if (isGradientColor(color) && color.colorStops.length > 0) {
        return color.colorStops[0].color;
    }
    return fallback;
}
