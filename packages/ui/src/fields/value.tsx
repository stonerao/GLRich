import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Input, Textarea } from '../primitives/input.js';
import { Select } from '../primitives/select.js';
import { Switch } from '../primitives/selection.js';
import { NumericField } from './numeric.js';
import { ColorField } from './color.js';

export interface ValueFieldDefinition {
    label: string;
    kind: 'text' | 'multiline' | 'number' | 'select' | 'boolean' | 'color' | 'datetime' | 'password';
    options?: { value: string; label: string }[];
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    nullable?: boolean;
    placeholder?: string;
}

export function CommitTextField({
    value,
    label,
    onValueCommit,
    multiline = false,
    rows = 4,
    disabled,
    placeholder,
    autoFocus,
    step,
    list,
    maxLength,
    type = 'text'
}: {
    value: unknown;
    label: string;
    onValueCommit: (value: string) => void;
    multiline?: boolean;
    disabled?: boolean;
    placeholder?: string;
    type?: 'text' | 'password' | 'date' | 'datetime-local';
    autoFocus?: boolean;
    step?: number;
    list?: string;
    maxLength?: number;
    rows?: number;
}) {
    const [editing, setEditing] = useState<string | null>(null),
        cancel = useRef(false);
    const current = value === null || value === undefined ? '' : String(value);
    const props = {
        'aria-label': label,
        'data-mogl-commit-field': '',
        'data-mogl-pending-input': editing !== null && editing !== current ? '' : undefined,
        disabled,
        placeholder,
        autoFocus,
        maxLength,
        value: editing ?? current,
        onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setEditing(event.target.value),
        onBlur: () => {
            if (!cancel.current && editing !== null && editing !== current) onValueCommit(editing);
            cancel.current = false;
            setEditing(null);
        },
        onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
            if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
                cancel.current = true;
                setEditing(null);
                event.stopPropagation();
                event.currentTarget.blur();
            }
        }
    };
    return multiline ? <Textarea {...props} rows={rows} /> : <Input {...props} type={type} step={step} list={list} />;
}

export function ValueField({
    definition,
    value,
    onValueCommit,
    disabled
}: {
    definition: ValueFieldDefinition;
    value: unknown;
    onValueCommit: (value: unknown) => void;
    disabled?: boolean;
}) {
    const { label, kind } = definition;
    if (kind === 'boolean')
        return (
            <Switch aria-label={label} checked={value === true} disabled={disabled} onCheckedChange={onValueCommit} />
        );
    if (kind === 'color')
        return (
            <ColorField
                label={label}
                value={typeof value === 'string' ? value : ''}
                disabled={disabled}
                onValueChange={onValueCommit}
            />
        );
    if (kind === 'number')
        return (
            <NumericField
                aria-label={label}
                value={typeof value === 'number' ? value : null}
                nullable={definition.nullable}
                min={definition.min}
                max={definition.max}
                step={definition.step}
                unit={definition.unit}
                disabled={disabled}
                onValueCommit={onValueCommit}
            />
        );
    if (kind === 'select') {
        const options = [...(definition.options || [])],
            selected = String(value ?? '');
        if (selected && !options.some((option) => option.value === selected))
            options.push({ value: selected, label: selected });
        return (
            <Select
                label={label}
                value={selected}
                options={options}
                disabled={disabled}
                onValueChange={onValueCommit}
            />
        );
    }
    return (
        <CommitTextField
            label={label}
            value={value}
            disabled={disabled}
            placeholder={definition.placeholder}
            multiline={kind === 'multiline'}
            type={kind === 'datetime' ? 'datetime-local' : kind === 'password' ? 'password' : 'text'}
            onValueCommit={onValueCommit}
        />
    );
}
