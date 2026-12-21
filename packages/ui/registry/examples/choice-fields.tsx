import { FieldRow, RadioGroup, RangeField } from '@w3d/ui';

export function ChoiceFields({ value, enabled, disabled, onValueChange, onEnabledChange }: { value: number; enabled: boolean; disabled?: boolean; onValueChange: (value: number) => void; onEnabledChange: (value: boolean) => void }) {
    return <><FieldRow label="比例"><RangeField aria-label="比例" min={0} max={100} value={value} disabled={disabled} onValueChange={onValueChange} /></FieldRow><FieldRow label="启用"><RadioGroup label="启用" value={enabled} options={[{ value: false, label: '关闭' }, { value: true, label: '开启' }]} disabled={disabled} onValueChange={onEnabledChange} /></FieldRow></>;
}
