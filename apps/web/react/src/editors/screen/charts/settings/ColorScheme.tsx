import { FieldRow, InlineColorPicker } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, type EditOption } from '../Fields';
import { PaletteEditor } from '../SeriesEditor';

export const defaultColorScheme = {
    selected: '#ffef6d', text: '#bcd3eb', line: '#666666',
    auxiliary: ['#1890ff', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d']
};
type ColorScheme = DataRecord & { selected: string | null; text: string | null; line: string | null; auxiliary: unknown[] };
export function readColorScheme(optionData: DataRecord, colorKey: string, fallback: ColorScheme = defaultColorScheme): ColorScheme {
    const colors = { ...record(record(optionData[colorKey]).colors) };
    for (const key of ['selected', 'text', 'line'] as const) if (colors[key] === undefined) colors[key] = fallback[key];
    colors.auxiliary = Array.isArray(colors.auxiliary) ? [...colors.auxiliary] : [...fallback.auxiliary];
    return colors as ColorScheme;
}
export function ColorSchemeSettings({ optionData, colorKey, edit, fallback }: { optionData: DataRecord; colorKey: string; edit: EditOption; fallback?: ColorScheme }) {
    const colors = readColorScheme(optionData, colorKey, fallback);
    const set = (key: string, value: unknown) => edit(draft => {
        draft[colorKey] = { ...record(draft[colorKey]), colors: { ...readColorScheme(draft, colorKey, fallback), [key]: value } };
    });
    return <ChartSection title="色系配置"><div className="chart-config-fields">
        {([['selected', '选中色'], ['text', '文字色'], ['line', '线条色']] as const).map(([key, label]) => <FieldRow key={key} label={label}><InlineColorPicker label={colorKey + ' ' + label} value={colors[key]} showAlpha onValueChange={value => set(key, value)} /></FieldRow>)}
    </div><div role="group" aria-label={colorKey + ' 辅助色'}><PaletteEditor value={colors.auxiliary} minItems={1} addColor="#1890ff" onChange={value => set('auxiliary', value)} /></div></ChartSection>;
}
