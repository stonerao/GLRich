import { ChoiceSelect } from '../choice.js';
import { NumericField } from '../numeric.js';
import { PaintPicker } from '../paint/Picker.js';
import type { ColorValue } from '../paint-value.js';
import { SettingItem } from '../settings.js';
import { fontFamilyOptions, fontWeightOptions, fontValue, updateFontValue, type FontStyleValue, type FontValueMode } from './model.js';

export type { FontStyleValue, FontValueMode } from './model.js';
export interface FontStyleFieldsProps {
    value: FontStyleValue;
    onValueChange(value: FontStyleValue): void;
    label: string;
    valueMode?: FontValueMode;
    colorKey?: 'color' | 'fill';
    disabled?: boolean;
    minFontSize?: number;
}

export function FontStyleFields({ value, onValueChange, label, valueMode = 'plain', colorKey = 'fill', disabled, minFontSize = 1 }: FontStyleFieldsProps) {
    const read = (key: string) => fontValue(value, key, valueMode);
    const change = (key: string, next: unknown) => onValueChange(updateFontValue(value, key, next, valueMode));
    const family = read('fontFamily') ?? 'SimSun', weight = read('fontWeight') ?? 'normal', size = read('fontSize');
    const color = read(colorKey);
    const families = fontFamilyOptions.some(item => item.value === family) ? fontFamilyOptions : [...fontFamilyOptions, { label: String(family), value: String(family) }];
    const weights = fontWeightOptions.some(item => item.value === weight) ? fontWeightOptions : [...fontWeightOptions, { label: String(weight), value: weight as string | number }];
    return <div className="mogl-font-fields" role="group" aria-label={label}>
        <SettingItem name="颜色"><PaintPicker label={label + '颜色'} value={(color === undefined ? '#b9b8ce' : color) as ColorValue} mode="full" disabled={disabled} onValueChange={next => change(colorKey, next)} /></SettingItem>
        <SettingItem name="大小"><NumericField aria-label={label + '字号'} value={size === null ? null : typeof size === 'number' ? size : 12} min={minFontSize} nullable disabled={disabled} onValueCommit={next => change('fontSize', next)} /></SettingItem>
        <SettingItem name="字体"><ChoiceSelect label={label + '字体'} value={family} options={families} disabled={disabled} onValueChange={next => change('fontFamily', next)} /></SettingItem>
        <SettingItem name="字重"><ChoiceSelect label={label + '字重'} value={weight} options={weights} disabled={disabled} onValueChange={next => change('fontWeight', next)} /></SettingItem>
        {(['dx', 'dy', 'angle'] as const).filter(key => Object.hasOwn(value, key)).map(key => {
            const stored = read(key), name = { dx: 'X轴偏移', dy: 'Y轴偏移', angle: '旋转' }[key];
            return <SettingItem key={key} name={name}><NumericField aria-label={label + name} value={stored === null ? null : typeof stored === 'number' ? stored : 0} nullable disabled={disabled}
                step={key === 'angle' ? .1 : 1} min={key === 'angle' ? 0 : undefined} max={key === 'angle' ? 360 : undefined} onValueCommit={next => change(key, next)} /></SettingItem>;
        })}
    </div>;
}
