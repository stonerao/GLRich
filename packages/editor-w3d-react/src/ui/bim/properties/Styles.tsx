import { ColorField, FieldRow, NumericField, RangeField } from '@w3d/ui';
import type { Config } from '../../../core/index.js';

const colors = [['idleColor', '待机色'], ['activeColor', '激活色'], ['infoColor', '提示色'], ['warningColor', '告警色'], ['majorColor', '重要色'], ['criticalColor', '严重色']];
const intensities = [['activeEmissiveIntensity', '激活发光强度'], ['infoEmissiveIntensity', '提示发光强度'], ['warningEmissiveIntensity', '告警发光强度'], ['majorEmissiveIntensity', '重要发光强度'], ['criticalEmissiveIntensity', '严重发光强度']];
export function BimStyleFields({ label, style, disabled, onChange }: { label: string; style: Config; disabled: boolean; onChange(patch: Config): void }) {
    return <div className="w3dr-bim-style-fields">{colors.map(([key, name]) => <FieldRow key={key} label={name}><ColorField label={label + name} value={String(style[key])} disabled={disabled} onValueChange={value => onChange({ [key]: value })} /></FieldRow>)}{intensities.map(([key, name]) => <FieldRow key={key} label={name}><div className="w3dr-bim-style-intensity"><RangeField aria-label={label + name + '滑块'} min={0} max={1} step={0.01} value={Number(style[key])} disabled={disabled} onValueChange={value => onChange({ [key]: value })} /><NumericField aria-label={label + name} value={Number(style[key])} min={0} max={1} step={0.01} disabled={disabled} onValueCommit={value => { if (value !== null) onChange({ [key]: value }); }} /></div></FieldRow>)}</div>;
}
