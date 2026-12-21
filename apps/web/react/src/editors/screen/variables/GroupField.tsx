import { useId } from 'react';
import { pageVariableGroupKey } from '@w3d/variables';
import { FieldRow, Select } from '@w3d/ui';

export function VariableGroupField({ label, rootLabel, groups, path, onChange, disabled }: {
    label: string;
    rootLabel: string;
    groups: readonly (readonly string[])[];
    path: readonly string[];
    onChange: (path: readonly string[]) => void;
    disabled?: boolean;
}) {
    const id = useId();
    const byKey = new Map([[], ...groups].map(group => [pageVariableGroupKey(group), group]));
    return <FieldRow label={label} htmlFor={id}>
        <Select
            id={id}
            label={label}
            value={pageVariableGroupKey(path)}
            placeholder="选择分组"
            options={[...byKey].map(([value, group]) => ({ value, label: group.join(' / ') || rootLabel }))}
            disabled={disabled}
            onValueChange={value => onChange(byKey.get(value) ?? [])}
        />
    </FieldRow>;
}
