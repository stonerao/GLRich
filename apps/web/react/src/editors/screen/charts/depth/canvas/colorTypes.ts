export interface GradientColor {
    type: 'linear' | 'radial';
    angle?: number;
    x?: number;
    y?: number;
    r?: number;
    colorStops: Array<{
        offset: number;
        color: string;
    }>;
}
export type ColorValue = string | GradientColor | null | undefined;
export type ColorPickerMode = 'simple' | 'gradient' | 'full';
export type ColorPickerDisplay = 'inline' | 'popover' | 'modal';
export type ColorPickerSize = 'small' | 'medium' | 'large';
export interface VColorPickerProps {
    modelValue: ColorValue;
    mode?: ColorPickerMode;
    display?: ColorPickerDisplay;
    showAlpha?: boolean;
    presets?: string[];
    size?: ColorPickerSize;
    disabled?: boolean;
    title?: string;
    format?: 'hex' | 'rgb' | 'hsl';
}
export const DEFAULT_PRESETS = [
    '#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1',
    '#eb2f96', '#13c2c2', '#fa8c16', '#a0d911', '#2f54eb',
    '#fadb14', '#ff4d4f', '#9254de', '#ff85c0', '#36cfc9',
    '#ffc53d', '#bae637', '#597ef7', '#ffec3d', '#ff7a45'
];
export const DEFAULT_GRADIENT_PRESETS: GradientColor[] = [
    {
        type: 'linear',
        angle: 90,
        colorStops: [
            { offset: 0, color: '#00d4ff' },
            { offset: 1, color: '#0078ff' }
        ]
    },
    {
        type: 'linear',
        angle: 90,
        colorStops: [
            { offset: 0, color: '#ff6b6b' },
            { offset: 1, color: '#ffd93d' }
        ]
    },
    {
        type: 'linear',
        angle: 135,
        colorStops: [
            { offset: 0, color: '#667eea' },
            { offset: 1, color: '#764ba2' }
        ]
    },
    {
        type: 'linear',
        angle: 90,
        colorStops: [
            { offset: 0, color: '#11998e' },
            { offset: 1, color: '#38ef7d' }
        ]
    }
];
export function isGradientColor(color: unknown): color is GradientColor {
    return color !== null && typeof color === 'object' && 'colorStops' in color;
}
export function isCssGradientString(value: unknown): value is string {
    return typeof value === 'string' && /^(linear|radial|conic)-gradient\(/i.test(value.trim());
}
function splitCssFunctionArgs(value: string): string[] {
    const args: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < value.length; index += 1) {
        const char = value[index];
        if (char === '(')
            depth += 1;
        if (char === ')')
            depth = Math.max(0, depth - 1);
        if (char === ',' && depth === 0) {
            args.push(value.slice(start, index).trim());
            start = index + 1;
        }
    }
    args.push(value.slice(start).trim());
    return args.filter(Boolean);
}
function getFunctionBody(value: string): string {
    const start = value.indexOf('(');
    const end = value.lastIndexOf(')');
    return start >= 0 && end > start ? value.slice(start + 1, end) : '';
}
function readCssColorToken(value: string): string | null {
    const color = value.trim();
    if (!color)
        return null;
    const functionMatch = color.match(/^(rgba?|hsla?)\(/i);
    if (functionMatch) {
        const end = color.indexOf(')');
        return end > 0 ? color.slice(0, end + 1) : null;
    }
    const hexMatch = color.match(/^#[0-9a-fA-F]{3,8}\b/);
    if (hexMatch)
        return hexMatch[0];
    const keywordMatch = color.match(/^[a-zA-Z]+/);
    if (keywordMatch) {
        const keyword = keywordMatch[0].toLowerCase();
        if (!['to', 'circle', 'ellipse', 'at', 'from', 'in'].includes(keyword))
            return keywordMatch[0];
    }
    return null;
}
export function getCssGradientFirstColor(value: unknown, fallback = '#1890ff'): string {
    if (isGradientColor(value))
        return value.colorStops[0]?.color || fallback;
    if (typeof value !== 'string')
        return fallback;
    const trimmed = value.trim();
    if (!isCssGradientString(trimmed))
        return trimmed || fallback;
    const args = splitCssFunctionArgs(getFunctionBody(trimmed));
    for (const arg of args) {
        const color = readCssColorToken(arg);
        if (color)
            return color;
    }
    return fallback;
}
export function parseCssLinearGradient(value: string): GradientColor | null {
    const trimmed = value.trim();
    if (!/^linear-gradient\(/i.test(trimmed))
        return null;
    const args = splitCssFunctionArgs(getFunctionBody(trimmed));
    if (!args.length)
        return null;
    let angle = 90;
    let colorArgs = args;
    const firstArg = args[0].trim();
    const angleMatch = firstArg.match(/^(-?\d+(?:\.\d+)?)deg$/i);
    if (angleMatch) {
        angle = Number(angleMatch[1]);
        colorArgs = args.slice(1);
    }
    else if (/^to\s+/i.test(firstArg)) {
        colorArgs = args.slice(1);
    }
    const colorStops = colorArgs
        .map((arg, index) => ({
        offset: colorArgs.length <= 1 ? 0 : index / (colorArgs.length - 1),
        color: readCssColorToken(arg) || ''
    }))
        .filter((stop) => stop.color);
    return colorStops.length >= 2
        ? {
            type: 'linear',
            angle,
            colorStops
        }
        : null;
}
export function getColorCssValue(color: ColorValue): string {
    if (!color)
        return 'transparent';
    if (typeof color === 'string')
        return color;
    if (isGradientColor(color)) {
        const stops = color.colorStops
            .map(s => `${s.color} ${s.offset * 100}%`)
            .join(', ');
        if (color.type === 'linear') {
            return `linear-gradient(${color.angle || 90}deg, ${stops})`;
        }
        return `radial-gradient(circle, ${stops})`;
    }
    return 'transparent';
}
export function getGradientStartColor(color: ColorValue): string {
    if (isGradientColor(color) && color.colorStops.length > 0) {
        return color.colorStops[0].color;
    }
    return typeof color === 'string' ? color : '#1890ff';
}
export function getGradientEndColor(color: ColorValue): string {
    if (isGradientColor(color) && color.colorStops.length > 1) {
        return color.colorStops[color.colorStops.length - 1].color;
    }
    return typeof color === 'string' ? color : '#1890ff';
}
export function createGradientColor(startColor: string, endColor: string, angle: number = 90, type: 'linear' | 'radial' = 'linear'): GradientColor {
    return {
        type,
        angle,
        colorStops: [
            { offset: 0, color: startColor },
            { offset: 1, color: endColor }
        ]
    };
}
export function parseColorValue(value: any): ColorValue {
    if (!value)
        return null;
    if (typeof value === 'string' && isCssGradientString(value))
        return parseCssLinearGradient(value) || value;
    if (typeof value === 'string')
        return value;
    if (typeof value === 'object' && value.colorStops) {
        return value as GradientColor;
    }
    return null;
}
