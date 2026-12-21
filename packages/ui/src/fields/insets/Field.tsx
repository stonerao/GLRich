import { useRef, useState } from 'react';
import { Input } from '../../primitives/input.js';
import { NumericField } from '../numeric.js';
import { SettingItem, SettingItemBox } from '../settings.js';
import { normalizeInsets, parseInsets, type Insets, type InsetsValue } from './model.js';

export type { Insets, InsetsValue } from './model.js';
export interface InsetsFieldProps {
    value: InsetsValue;
    onValueCommit(value: Insets): boolean | void;
    label: string;
    disabled?: boolean;
    min?: number;
    max?: number;
}

export function InsetsField({ value, onValueCommit, label, disabled, min, max }: InsetsFieldProps) {
    const current = normalizeInsets(value), formatted = current.join(',');
    const [editing, setEditing] = useState<string | null>(null), [invalid, setInvalid] = useState(false);
    const cancelBlur = useRef(false);
    const commit = () => {
        if (editing === null) return;
        const next = parseInsets(editing);
        if (next.some(number => !Number.isFinite(number) || min !== undefined && number < min || max !== undefined && number > max)) { setInvalid(true); return; }
        if (next.join(',') !== formatted && onValueCommit(next) === false) { setInvalid(true); return; }
        setEditing(null); setInvalid(false);
    };
    return <div className="mogl-insets" role="group" aria-label={label}>
        <Input data-mogl-escape-cancel="" aria-label={label + '简写'} aria-invalid={invalid} disabled={disabled} value={editing ?? formatted} placeholder="上,右,下,左"
            onChange={event => { setEditing(event.target.value); setInvalid(false); }}
            onBlur={() => { if (cancelBlur.current) cancelBlur.current = false; else commit(); }}
            onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') { cancelBlur.current = true; setEditing(null); setInvalid(false); event.currentTarget.blur(); event.stopPropagation(); }
            }} />
        <SettingItemBox name="四边" itemRightStyle={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            {['上', '右', '下', '左'].map((side, index) => <SettingItem key={side} name={side}><NumericField aria-label={label + side} value={current[index]} disabled={disabled} min={min} max={max} onValueCommit={number => {
                const next: Insets = [...current]; next[index] = number ?? 0; return onValueCommit(next);
            }} /></SettingItem>)}
        </SettingItemBox>
    </div>;
}
