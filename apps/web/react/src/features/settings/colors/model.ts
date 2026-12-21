import type { CSSProperties } from 'react';
import type { ColorSwatch } from '@w3d/ui';
import colors from './color-palette.json';
import recommended from './recommended-colors.json';

export const themeColors = colors;
export const recommendedThemeColors = recommended;

export function filterThemeColors(query: string) {
    const search = query.trim().toLowerCase();
    return themeColors.filter(color => [color.name, color.pinyin, color.hex, color.RGB.join(',')].some(value => value.toLowerCase().includes(search)));
}

function rgb(hex: string) {
    return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
}

function luminance(channels: number[]) {
    const values = channels.map(channel => {
        const value = channel / 255;
        return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}

function contrast(first: number[], second: number[]) {
    const a = luminance(first), b = luminance(second);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

export function accentStyle(color: ColorSwatch | null, theme: string): CSSProperties | undefined {
    if (!color) return undefined;
    const source = rgb(color.hex), light = theme === 'light', background = rgb(light ? '#edf0f4' : '#20252d');
    const mix = (amount: number) => source.map(channel => Math.round(channel + ((light ? 0 : 255) - channel) * amount));
    let tone = source;
    if (contrast(tone, background) < 4.5) {
        let low = 0, high = 1;
        for (let index = 0; index < 16; index++) {
            const middle = (low + high) / 2;
            if (contrast(mix(middle), background) >= 4.5) high = middle;
            else low = middle;
        }
        tone = mix(high);
    }
    return {
        '--mogl-accent': `rgb(${tone.join(', ')})`,
        '--mogl-accent-ink': contrast(tone, [0, 0, 0]) >= contrast(tone, [255, 255, 255]) ? '#000000' : '#ffffff',
        '--mogl-accent-subtle': 'color-mix(in srgb, var(--mogl-accent) 12%, var(--mogl-surface))'
    } as CSSProperties;
}

export function storedAccent(stored: Record<string, unknown>): ColorSwatch | null {
    const hex = stored.appTheme;
    if (typeof hex !== 'string' || !/^#[\da-f]{6}$/i.test(hex)) return null;
    const preset = [...themeColors, ...recommendedThemeColors].find(color => color.hex.toLowerCase() === hex.toLowerCase());
    const detail = stored.appThemeDetail && typeof stored.appThemeDetail === 'object' && !Array.isArray(stored.appThemeDetail) ? stored.appThemeDetail as Record<string, unknown> : {};
    const channels = Array.isArray(detail.RGB) && detail.RGB.length === 3 && detail.RGB.every(value => typeof value === 'number' && Number.isFinite(value)) ? detail.RGB as number[] : preset?.RGB ?? rgb(hex);
    return { ...detail, hex, name: typeof detail.name === 'string' ? detail.name : preset?.name ?? '自选色', pinyin: typeof detail.pinyin === 'string' ? detail.pinyin : preset?.pinyin, RGB: channels };
}
