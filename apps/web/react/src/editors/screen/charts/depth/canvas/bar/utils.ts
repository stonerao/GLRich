export interface ColorStop {
    offset: number;
    color: string;
}
export interface LegendItem {
    label: string;
    color: any;
}
export interface ChartAreaInfo {
    padding: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    };
    chartWidth: number;
    chartHeight: number;
    groupWidth: number;
    categoryCount: number;
}
export interface BarLayout {
    categoryStart: number;
    categoryStartRatio: number;
    categoryEndRatio: number;
    dimensionLayouts: Array<{
        start: number;
        startRatio: number;
        endRatio: number;
    }>;
}
export type ShadeFactor = number | {
    min: number;
    max: number;
};
export const LEGEND_LABEL_SPACING = 8;
export const DEFAULT_LABEL_CONFIG = {
    showValue: true,
    showPercent: false,
    valueFontSize: 14,
    valueFontFamily: 'Arial',
    valueFontWeight: 'bold',
    valueColor: '#00d4ff',
    valueOffsetX: 0,
    valueOffsetY: 0,
    valueFormatter: '{value}',
    percentFontSize: 12,
    percentFontFamily: 'Arial',
    percentFontWeight: 'normal',
    percentColor: '#ffef6d',
    percentOffsetX: 0,
    percentOffsetY: 0,
    percentDigits: 1,
    percentBase: 'total',
    percentFormatter: '{value}%'
};
export const clampColorValue = (value: number, min = 0, max = 255) => Math.min(Math.max(value, min), max);
export const parseColorString = (color: string) => {
    const trimmed = color.trim().toLowerCase();
    if (trimmed.startsWith('#')) {
        const hex = trimmed.slice(1);
        if (hex.length === 3) {
            const r = parseInt(hex[0] + hex[0], 16);
            const g = parseInt(hex[1] + hex[1], 16);
            const b = parseInt(hex[2] + hex[2], 16);
            return { r, g, b, a: 1 };
        }
        if (hex.length === 6 || hex.length === 8) {
            const r = parseInt(hex.slice(0, 2), 16);
            const g = parseInt(hex.slice(2, 4), 16);
            const b = parseInt(hex.slice(4, 6), 16);
            const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
            return { r, g, b, a };
        }
        return null;
    }
    const rgbMatch = trimmed.match(/rgba?\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (rgbMatch) {
        const r = clampColorValue(parseFloat(rgbMatch[1]));
        const g = clampColorValue(parseFloat(rgbMatch[2]));
        const b = clampColorValue(parseFloat(rgbMatch[3]));
        const a = rgbMatch[4] !== undefined ? Math.min(Math.max(parseFloat(rgbMatch[4]), 0), 1) : 1;
        return { r, g, b, a };
    }
    return null;
};
export const toRgbaString = ({ r, g, b, a }: {
    r: number;
    g: number;
    b: number;
    a: number;
}) => `rgba(${clampColorValue(Math.round(r))}, ${clampColorValue(Math.round(g))}, ${clampColorValue(Math.round(b))}, ${Math.min(Math.max(a, 0), 1)})`;
export const adjustColor = (color: string, factor: number) => {
    const parsed = parseColorString(color);
    if (!parsed)
        return color;
    return toRgbaString({
        r: parsed.r * factor,
        g: parsed.g * factor,
        b: parsed.b * factor,
        a: parsed.a
    });
};
export const getColorStops = (color: any): ColorStop[] => {
    if (typeof color === 'string') {
        return [
            { offset: 0, color },
            { offset: 1, color }
        ];
    }
    if (typeof color === 'object' && Array.isArray(color?.colorStops) && color.colorStops.length > 0) {
        return color.colorStops
            .filter((stop: any) => typeof stop?.color === 'string')
            .map((stop: any) => ({
            offset: typeof stop.offset === 'number' ? stop.offset : 0,
            color: stop.color as string
        }))
            .sort((a: ColorStop, b: ColorStop) => a.offset - b.offset);
    }
    return [{ offset: 0, color: '#000000' }];
};
export const getGradientAngle = (color: any): number => {
    if (typeof color === 'object' && color.angle !== undefined) {
        return color.angle;
    }
    return 90;
};
export const clampNumber = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
export const clampWithMargin = (value: number, min: number, max: number, fallback: number) => {
    if (min > max)
        return fallback;
    if (value < min)
        return min;
    if (value > max)
        return max;
    return value;
};
export const parseSpeedValue = (speed: any, defaultValue = 1) => {
    if (typeof speed === 'number' && !Number.isNaN(speed))
        return speed;
    if (typeof speed === 'string') {
        const parsed = parseFloat(speed);
        if (!Number.isNaN(parsed))
            return parsed;
    }
    return defaultValue;
};
export const parseLength = (value: any, total: number, fallback: number) => {
    if (typeof value === 'number' && !Number.isNaN(value))
        return value;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.endsWith('%')) {
            const percent = parseFloat(trimmed);
            if (!Number.isNaN(percent)) {
                return (percent / 100) * total;
            }
        }
        const parsed = parseFloat(trimmed);
        if (!Number.isNaN(parsed))
            return parsed;
    }
    return fallback;
};
export const parseBarThickness = (value: any, total: number, fallback: number) => {
    if (total <= 0)
        return fallback;
    return parseLength(value, total, fallback);
};
export const hasCustomGapValue = (value: any) => {
    if (value === null || value === undefined)
        return false;
    if (typeof value === 'number')
        return true;
    if (typeof value === 'string') {
        return value.trim() !== '';
    }
    return false;
};
export const parseBarGap = (value: any, reference: number, total: number, fallback: number) => {
    if (typeof value === 'number' && !Number.isNaN(value))
        return value;
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed.endsWith('%')) {
            const percent = parseFloat(trimmed);
            if (!Number.isNaN(percent)) {
                return (percent / 100) * reference;
            }
        }
        const parsed = parseFloat(trimmed);
        if (!Number.isNaN(parsed))
            return parsed;
    }
    if (total > 0) {
        return Math.min(reference, total / 20);
    }
    return fallback;
};
export const toNonNegativeNumber = (value: any, fallback = 0) => {
    if (typeof value === 'number' && Number.isFinite(value))
        return Math.max(value, 0);
    const parsed = Number(value);
    if (Number.isFinite(parsed))
        return Math.max(parsed, 0);
    return Math.max(fallback, 0);
};
export const resolveLabelConfig = (labelConfig: any = {}) => ({
    ...DEFAULT_LABEL_CONFIG,
    ...labelConfig
});
export const buildFontString = (options: Record<string, any>, fallbackSize: number, fallbackFamily = 'Arial') => {
    const fontStyle = options?.fontStyle || 'normal';
    const fontWeight = options?.fontWeight || 'normal';
    const fontSize = options?.fontSize ?? fallbackSize;
    const fontFamily = options?.fontFamily || fallbackFamily;
    return `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
};
export const resolveAxisLimit = (axisConfig: any, type: 'min' | 'max', dataMin: number, dataMax: number, fallback: number) => {
    const configValue = axisConfig?.[type];
    if (typeof configValue === 'number' && !Number.isNaN(configValue))
        return configValue;
    if (configValue === 'dataMin')
        return dataMin;
    if (configValue === 'dataMax')
        return dataMax;
    return fallback;
};
export const getAxisLineStyle = (axis: any, fallbackColor: string, fallbackWidth: number) => {
    const axisLine = axis?.axisLine || {};
    const lineStyle = axisLine.lineStyle || {};
    return {
        color: lineStyle.color || fallbackColor,
        width: typeof lineStyle.width === 'number' ? lineStyle.width : fallbackWidth
    };
};
export const getSplitLineStyle = (axis: any, fallbackColor: string, fallbackWidth: number) => {
    const splitLine = axis?.splitLine || {};
    const lineStyle = splitLine.lineStyle || {};
    const dashType = lineStyle.type;
    return {
        color: lineStyle.color || fallbackColor,
        width: typeof lineStyle.width === 'number' ? lineStyle.width : fallbackWidth,
        dash: dashType === 'dashed' ? [6, 6] : dashType === 'dotted' ? [2, 4] : []
    };
};
export const normalizePadding = (padding: any) => {
    const defaultPadding = { top: 0, right: 0, bottom: 0, left: 0 };
    if (typeof padding === 'number' && Number.isFinite(padding)) {
        const value = Math.max(padding, 0);
        return { top: value, right: value, bottom: value, left: value };
    }
    if (Array.isArray(padding)) {
        const values = padding.map(item => toNonNegativeNumber(item, 0));
        if (values.length === 0)
            return defaultPadding;
        if (values.length === 1) {
            const value = values[0];
            return { top: value, right: value, bottom: value, left: value };
        }
        if (values.length === 2) {
            const [vertical, horizontal] = values;
            return { top: vertical, right: horizontal, bottom: vertical, left: horizontal };
        }
        if (values.length === 3) {
            const [top, horizontal, bottom] = values;
            return { top, right: horizontal, bottom, left: horizontal };
        }
        const [top, right, bottom, left] = values;
        return {
            top: toNonNegativeNumber(top, 0),
            right: toNonNegativeNumber(right, 0),
            bottom: toNonNegativeNumber(bottom, 0),
            left: toNonNegativeNumber(left, 0)
        };
    }
    if (typeof padding === 'object' && padding !== null) {
        return {
            top: toNonNegativeNumber(padding.top, 0),
            right: toNonNegativeNumber(padding.right, 0),
            bottom: toNonNegativeNumber(padding.bottom, 0),
            left: toNonNegativeNumber(padding.left, 0)
        };
    }
    return defaultPadding;
};
export const formatAxisLabelValue = (value: number, axisLabel: any) => {
    const safeValue = Number.isFinite(value) ? (Math.abs(value) < 1e-10 ? 0 : value) : 0;
    const valueStr = Number.isFinite(safeValue) ? parseFloat(safeValue.toFixed(12)).toString() : '0';
    if (!axisLabel)
        return valueStr;
    const { formatter } = axisLabel;
    if (typeof formatter === 'string') {
        return formatter.replace('{value}', valueStr);
    }
    if (typeof formatter === 'function') {
        try {
            return formatter(value);
        }
        catch (error) {
            console.warn('[Bar25D] Axis formatter error:', error);
        }
    }
    return valueStr;
};
export const applyFormatter = (value: number, formatter: any, defaultPrecision?: number) => {
    const safeValue = Number.isFinite(value) ? value : 0;
    const valueText = typeof defaultPrecision === 'number'
        ? safeValue.toFixed(defaultPrecision)
        : safeValue.toString();
    if (typeof formatter === 'string') {
        return formatter.replace('{value}', valueText);
    }
    if (typeof formatter === 'function') {
        try {
            const result = formatter(safeValue);
            return typeof result === 'string' ? result : valueText;
        }
        catch (error) {
            console.warn('[Bar25D] Label formatter error:', error);
        }
    }
    return valueText;
};
