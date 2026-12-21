import { useRef, useState, type ComponentProps } from 'react';
import { Input } from '../primitives/input.js';

export interface NumericFieldProps extends Omit<ComponentProps<'input'>, 'value' | 'defaultValue' | 'onChange' | 'type'> {
    value: number | null;
    onValueCommit: (value: number | null) => boolean | void;
    nullable?: boolean;
    unit?: string;
    precision?: number;
}

export function NumericField({ value, onValueCommit, nullable = false, unit, precision, min, max, step = 1, ...props }: NumericFieldProps) {
    const [editing, setEditing] = useState<string | null>(null);
    const [invalid, setInvalid] = useState(false);
    const cancelBlur = useRef(false);
    const commit = () => {
        if (editing === null) return;
        if (editing.trim() === '' && nullable) {
            const accepted = onValueCommit(null) !== false;
            setInvalid(!accepted); if (accepted) setEditing(null); return;
        }
        let next = editing.trim() === '' ? NaN : Number(editing);
        if (precision !== undefined && Number.isFinite(next)) {
            next = Number(next.toFixed(precision));
            if (min !== undefined) next = Math.max(Number(min), next);
            if (max !== undefined) next = Math.min(Number(max), next);
        }
        const outside = !Number.isFinite(next) ||
            (min !== undefined && next < Number(min)) || (max !== undefined && next > Number(max));
        setInvalid(outside);
        if (outside) return;
        if (next !== value && onValueCommit(next) === false) { setInvalid(true); return; }
        setEditing(null);
    };
    return <div className="mogl-numeric">
        <Input data-mogl-escape-cancel="" data-mogl-commit-field="" data-mogl-pending-input={editing !== null && editing !== (value === null ? '' : String(value)) ? '' : undefined} inputMode="decimal" type="number" value={editing ?? (value === null ? '' : String(value))}
            aria-invalid={invalid || props['aria-invalid']} min={min} max={max} step={step} {...props}
            onChange={event => { setEditing(event.target.value); setInvalid(false); }}
            onBlur={event => {
                if (cancelBlur.current) cancelBlur.current = false;
                else commit();
                props.onBlur?.(event);
            }}
            onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') {
                    cancelBlur.current = true; setEditing(null); setInvalid(false); event.currentTarget.blur();
                }
                props.onKeyDown?.(event);
            }} />
        {unit && <span className="mogl-numeric-unit">{unit}</span>}
    </div>;
}
