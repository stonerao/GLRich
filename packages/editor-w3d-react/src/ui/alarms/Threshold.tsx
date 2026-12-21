import { FieldRow, Select } from '@w3d/ui';
import { getDefaultValue, type VariableType } from '@w3d/variables';
import { VariableValueEditor } from '../variables/ValueEditor.js';

const types = [{ value: 'number', label: '数值' }, { value: 'string', label: '文本' }, { value: 'boolean', label: '布尔' }, { value: 'array', label: '数组' }, { value: 'object', label: '对象' }];
export function AlarmThreshold({ label, value, onChange }: { label: string; value: unknown; onChange(value: unknown): void }) {
    const type: VariableType = Array.isArray(value) ? 'array' : value !== null && typeof value === 'object' ? 'object' : typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
    return <><FieldRow label={label + '类型'}><Select label={label + '类型'} value={type} options={types} onValueChange={next => onChange(getDefaultValue(next as VariableType))} /></FieldRow><FieldRow label={label}><VariableValueEditor key={type} label={label} type={type} value={value} onChange={onChange} /></FieldRow></>;
}
