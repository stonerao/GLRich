export type FontStyleValue = Record<string, unknown>;
export type FontValueMode = 'plain' | 'wrapped';

export const fontFamilyOptions = [{ label: '宋体', value: 'SimSun' }, { label: '黑体', value: 'SimHei' }, { label: '楷体', value: '楷体' }];
export const fontWeightOptions: { label: string; value: string | number }[] = [
    ...[100, 200, 300, 400, 500, 600].map(value => ({ label: String(value), value })),
    { label: '正常', value: 'normal' }, { label: '加粗', value: 'bold' }, { label: '细体', value: 'lighter' }, { label: '更粗', value: 'bolder' }
];

export function fontValue(style: FontStyleValue, key: string, mode: FontValueMode) {
    const stored = style[key];
    return mode === 'wrapped' && stored && typeof stored === 'object' ? (stored as FontStyleValue).value : stored;
}

export function updateFontValue(style: FontStyleValue, key: string, value: unknown, mode: FontValueMode): FontStyleValue {
    const stored = style[key];
    const wrapper = stored && typeof stored === 'object' ? stored : {};
    return { ...style, [key]: mode === 'wrapped' ? { ...wrapper, value } : value };
}
