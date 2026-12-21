import { useState } from 'react';
import { NumericField, RangeField } from '@w3d/ui';

export function PropertyNumber({ value, label, min, max, step = 0.1, slider = false, disabled, placeholder, emptyValue, onCommit }: { value: number; label: string; min?: number; max?: number; step?: number; slider?: boolean; disabled?: boolean; placeholder?: string; emptyValue?: number; onCommit(value: number): boolean | void }) {
    const [draft, setDraft] = useState<{ base: number; value: number } | null>(null);
    return <div className="w3dr-property-number"><NumericField aria-label={label} value={value} min={min} max={max} step={step} placeholder={placeholder} disabled={disabled} nullable={emptyValue !== undefined} onValueCommit={next => next !== null ? onCommit(next) : emptyValue !== undefined ? onCommit(emptyValue) : undefined} />{slider && <RangeField aria-label={label + '滑块'} value={draft?.base === value ? draft.value : value} min={min ?? 0} max={max ?? 100} step={step} disabled={disabled}
        onValueChange={next => setDraft({ base: value, value: next })} onValueCommit={next => { setDraft(null); if (next !== value) onCommit(next); }} onBlur={() => setDraft(null)} onPointerCancel={() => setDraft(null)} />}</div>;
}
