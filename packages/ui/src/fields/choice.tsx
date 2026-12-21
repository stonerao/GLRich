import { useId, useRef, type ComponentProps, type ReactNode } from 'react';
import { cx } from '../utils.js';
import { Select } from '../primitives/select.js';

export type ChoiceValue = string | number | boolean;
export function RangeField({ value, onValueChange, onValueCommit, className, onPointerUp, onPointerCancel, onKeyUp, onBlur, ...props }: Omit<ComponentProps<'input'>, 'type' | 'value' | 'defaultValue' | 'onChange'> & { value: number; onValueChange: (value: number) => void; onValueCommit?(value: number): void }) {
    const pending = useRef<number | null>(null), finish = () => { const next = pending.current; pending.current = null; if (next !== null) onValueCommit?.(next); };
    return <input {...props} className={cx('mogl-range', className)} type="range" value={value} onChange={event => { pending.current = event.currentTarget.valueAsNumber; onValueChange(pending.current); }}
        onPointerUp={event => { finish(); onPointerUp?.(event); }} onKeyUp={event => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) finish(); onKeyUp?.(event); }}
        onBlur={event => { finish(); onBlur?.(event); }} onPointerCancel={event => { pending.current = null; onPointerCancel?.(event); }} />;
}
export function SliderField({ label, showValue = true, ...props }: ComponentProps<typeof RangeField> & { label?: ReactNode; showValue?: boolean }) {
    return <div className="mogl-slider-field">{(label || showValue) && <div><span>{label}</span>{showValue && <output>{props.value}</output>}</div>}<RangeField aria-label={typeof label === 'string' ? label : undefined} {...props} /></div>;
}
export function ChoiceSelect<T>({ value, options, onValueChange, ...props }: Omit<ComponentProps<typeof Select>, 'value' | 'defaultValue' | 'options' | 'onValueChange'> & { value: T | undefined; options: readonly { value: T; label: string; disabled?: boolean }[]; onValueChange(value: T): void }) {
    const index = options.findIndex(option => option.value === value);
    return <Select {...props} value={index < 0 ? '' : 'choice-' + index} options={options.map((option, at) => ({ ...option, value: 'choice-' + at }))} onValueChange={next => { const option = options[Number(next.slice(7))]; if (option) onValueChange(option.value); }} />;
}
export function RadioGroup<T extends ChoiceValue>({ value, options, onValueChange, label, name, disabled }: { value: T; options: { value: T; label: string; disabled?: boolean }[]; onValueChange: (value: T) => void; label: string; name?: string; disabled?: boolean }) {
    const id = useId();
    return <div className="mogl-radio-group" role="radiogroup" aria-label={label}>{options.map((option, index) => <label key={index} className="mogl-radio-option"><input type="radio" name={name || id} value={index} checked={option.value === value} disabled={disabled || option.disabled} onChange={() => onValueChange(option.value)} /><span>{option.label}</span></label>)}</div>;
}
