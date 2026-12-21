import { Button } from '../../primitives/button.js';
import { Select } from '../../primitives/select.js';
import { ColorField } from '../color.js';
import type { ColorFormat } from '../color-space.js';
import { FieldRow } from '../field.js';
import { NumericField } from '../numeric.js';
import type { ColorPickerMode } from '../paint-value.js';
import { changePaintType, paintRecord, paintState } from './model.js';

export interface PaintFieldProps {
    value: unknown;
    onValueChange(value: unknown): void;
    label: string;
    mode?: ColorPickerMode;
    showAlpha?: boolean;
    presets?: readonly string[];
    format?: ColorFormat;
    disabled?: boolean;
    className?: string;
}

export function PaintField({ value, onValueChange, label, mode: pickerMode = 'full', showAlpha = true, presets, format, disabled, className = '' }: PaintFieldProps) {
    const { gradient, stops, mode, angle } = paintState(value);
    const updateStop = (index: number, patch: Record<string, unknown>) => onValueChange({
        ...gradient,
        colorStops: stops.map((stop, current) => current === index ? { ...paintRecord(stop), ...patch } : stop)
    });
    return (
        <fieldset className={'mogl-paint-field ' + className} disabled={disabled} aria-label={label + '颜色配置'}>
            {pickerMode !== 'simple' && <Select label={label + '模式'} value={mode} disabled={disabled}
                options={[{ value: 'solid', label: '纯色' }, { value: 'linear', label: '渐变' }, { value: 'radial', label: '径向渐变' }]}
                onValueChange={next => onValueChange(changePaintType(value, next))} />}
            {mode !== 'solid' ? <>
                {mode === 'radial' && Boolean(gradient.cssRadial) && <p>半径随画布自动计算；调整半径后使用固定椭圆。</p>}
                {mode === 'linear' ? (
                    <FieldRow label="角度"><NumericField aria-label={label + '角度'} value={angle} unit="°" disabled={disabled}
                        onValueCommit={angle => { if (angle !== null) onValueChange({ ...gradient, angle, cssDirection: undefined }); }} /></FieldRow>
                ) : (['x', 'y', 'r', 'ry'] as const).map((key, index) => (
                    <FieldRow key={key} label={['中心 X', '中心 Y', '半径', '半径 Y'][index]}>
                        <NumericField aria-label={label + ['中心X', '中心Y', '半径', '半径Y'][index]} value={Number(gradient[key] ?? (key === 'ry' ? gradient.r : undefined) ?? .5)} min={0} max={1} step={.05} disabled={disabled}
                            onValueCommit={next => { if (next !== null) onValueChange({ ...gradient, [key]: next, ...((key === 'r' || key === 'ry') && gradient.cssRadial ? { cssRadial: undefined } : {}) }); }} />
                    </FieldRow>
                ))}
                {stops.map((stop, index) => (
                    <div key={index} className="mogl-paint-stop">
                        <ColorField label={label + '色标' + (index + 1)} value={String(paintRecord(stop).color || '#31c7d5')}
                            disabled={disabled} showAlpha={showAlpha} presets={presets} format={format}
                            onValueChange={color => updateStop(index, { color })} />
                        <NumericField aria-label={label + '色标位置' + (index + 1)} min={0} max={1} step={.05} value={Number(paintRecord(stop).offset ?? 0)}
                            disabled={disabled} onValueCommit={offset => updateStop(index, { offset })} />
                        <Button disabled={disabled || stops.length <= 2} variant="ghost" aria-label={label + '删除色标' + (index + 1)}
                            onClick={() => onValueChange({ ...gradient, colorStops: stops.filter((_, current) => current !== index) })}>×</Button>
                    </div>
                ))}
                <Button variant="ghost" disabled={disabled}
                    onClick={() => onValueChange({ ...gradient, colorStops: [...stops, { offset: 1, color: '#31c7d5' }] })}>添加色标</Button>
            </> : <ColorField label={label} value={typeof value === 'string' ? value : ''} showAlpha={showAlpha}
                presets={presets} format={format} disabled={disabled} onValueChange={onValueChange} />}
        </fieldset>
    );
}
