import { colorWithAlpha, type PickerColor } from './color-value.js';

export interface HsvColor { h: number; s: number; v: number }
export type ColorFormat = 'hex' | 'rgb' | 'hsl';
export function pickerFormat(value: string): ColorFormat {
    if (/^rgba?\(/i.test(value.trim())) return 'rgb';
    return /^hsla?\(/i.test(value.trim()) ? 'hsl' : 'hex';
}

export function pickerRgb(color: PickerColor) {
    return { r: parseInt(color.hex.slice(1, 3), 16), g: parseInt(color.hex.slice(3, 5), 16), b: parseInt(color.hex.slice(5, 7), 16) };
}

export function pickerHsv(color: PickerColor): HsvColor {
    const rgb = pickerRgb(color), red = rgb.r / 255, green = rgb.g / 255, blue = rgb.b / 255;
    const high = Math.max(red, green, blue), low = Math.min(red, green, blue), delta = high - low;
    let hue = 0;
    if (delta) {
        if (high === red) hue = (green - blue) / delta;
        else if (high === green) hue = (blue - red) / delta + 2;
        else hue = (red - green) / delta + 4;
    }
    return { h: (hue * 60 + 360) % 360, s: high ? delta / high : 0, v: high };
}

export function hsvPicker(hsv: HsvColor, alpha: number): PickerColor {
    const hue = ((hsv.h % 360) + 360) % 360 / 60, sector = Math.floor(hue), fraction = hue - sector;
    const low = hsv.v * (1 - hsv.s), falling = hsv.v * (1 - fraction * hsv.s), rising = hsv.v * (1 - (1 - fraction) * hsv.s);
    const sectors = [[hsv.v, rising, low], [falling, hsv.v, low], [low, hsv.v, rising], [low, falling, hsv.v], [rising, low, hsv.v], [hsv.v, low, falling]];
    const hex = '#' + sectors[sector].map(channel => Math.round(channel * 255).toString(16).padStart(2, '0')).join('');
    return { hex, alpha };
}

export function formatPickerColor(color: PickerColor, format: ColorFormat): string {
    if (format === 'hex') return colorWithAlpha(color.hex, color.alpha);
    const { r, g, b } = pickerRgb(color), alpha = Number(color.alpha.toFixed(4));
    if (format === 'rgb') return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
    const high = Math.max(r, g, b) / 255, low = Math.min(r, g, b) / 255, lightness = (high + low) / 2;
    const saturation = high === low ? 0 : (high - low) / (1 - Math.abs(2 * lightness - 1));
    const body = `${Math.round(pickerHsv(color).h)}, ${Math.round(saturation * 100)}%, ${Math.round(lightness * 100)}%`;
    return alpha === 1 ? `hsl(${body})` : `hsla(${body}, ${alpha})`;
}

export const colorPresets = ['#ffffff', '#d1d5db', '#94a3b8', '#111827', '#000000', '#2563eb', '#06b6d4', '#14b8a6', '#22c55e', '#84cc16', '#eab308', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#8b5cf6'];
export const advancedColorPresets = ['#ffffff', '#000000', '#808080', '#c0c0c0', '#ff0000', '#ff6600', '#ffcc00', '#ffff00', '#99ff00', '#00ff00', '#00ff99', '#00ffff', '#0099ff', '#0000ff', '#6600ff', '#ff00ff', '#ff0099', '#cc6600', '#996633', '#663300', '#ff9999', '#ffcc99', '#ffff99', '#ccff99', '#99ffcc', '#99ffff', '#99ccff', '#9999ff'];
