import { Button } from '../../primitives/button.js';
import { DEFAULT_GRADIENT_PRESETS } from '../paint-value.js';
import { PaintField, type PaintFieldProps } from './Field.js';
import { paintPreview, paintRecord, paintState } from './model.js';

export interface PaintPanelProps extends PaintFieldProps {
    onConfirm?(): void;
    onCancel?(): void;
}

export function PaintPanel({ onConfirm, onCancel, ...props }: PaintPanelProps) {
    const { mode } = paintState(props.value);
    return (
        <section className="mogl-paint-panel" aria-label={props.label + '色板面板'}>
            <div className="mogl-paint-preview" aria-label={props.label + '颜色预览'} style={{ background: paintPreview(props.value) }} />
            <PaintField {...props} value={props.value ?? '#1890ff'} />
            {props.mode !== 'simple' && mode !== 'solid' && <section className="mogl-paint-presets" aria-label="渐变预设">
                {DEFAULT_GRADIENT_PRESETS.map((preset, index) => (
                    <Button key={index} aria-label={'渐变预设 ' + (index + 1)} disabled={props.disabled}
                        style={{ background: paintPreview(preset) }} onClick={() => props.onValueChange({ ...paintRecord(props.value), ...structuredClone(preset) })} />
                ))}
            </section>}
            {(onCancel || onConfirm) && <footer className="mogl-paint-actions">
                {onCancel && <Button disabled={props.disabled} variant="secondary" onClick={onCancel}>取消</Button>}
                {onConfirm && <Button disabled={props.disabled} onClick={onConfirm}>确定</Button>}
            </footer>}
        </section>
    );
}
