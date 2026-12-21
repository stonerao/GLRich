import { useLayoutEffect, useRef, useState } from 'react';
import { Dialog, DialogTrigger } from '../primitives/dialog.js';
import { Input } from '../primitives/input.js';
import { NumericField } from './numeric.js';
import { ColorPanel } from './color-panel.js';
import { advancedColorPresets, colorPresets, formatPickerColor, pickerFormat, type ColorFormat } from './color-space.js';
import { colorWithAlpha, readPickerColor, type PickerColor } from './color-value.js';
import { useOverlayDepth } from '../provider.js';

export interface ColorPickerProps {
    value?: string;
    onValueChange(value: string): void;
    onValueCommit?(value: string): void;
    label?: string;
    disabled?: boolean;
    presets?: readonly string[];
    allowInvalidText?: boolean;
    commitOnClose?: boolean;
    compact?: boolean;
    showAlpha?: boolean;
    format?: ColorFormat;
}

export function ColorPicker({ value = '#000000', onValueChange: onChange, onValueCommit, label = '颜色', disabled, presets = colorPresets, allowInvalidText = false, commitOnClose = false, compact = false, showAlpha = true, format }: ColorPickerProps) {
    const depth = useOverlayDepth();
    const parser = useRef<HTMLSpanElement>(null), trigger = useRef<HTMLButtonElement>(null);
    const [state, setState] = useState<{ value: string; color: PickerColor | null } | null>(null);
    const [open, setOpen] = useState(false), [original, setOriginal] = useState(value), [recent, setRecent] = useState<string[]>([]);
    const [draft, setDraft] = useState<string | null>(null), [invalid, setInvalid] = useState(false);
    const onValueChange = (text: string) => {
        const opaque = !showAlpha && parser.current ? readPickerColor(parser.current, text) : null;
        onChange(opaque ? formatPickerColor({ ...opaque, alpha: 1 }, pickerFormat(text)) : text);
    };
    useLayoutEffect(() => {
        const color = readPickerColor(parser.current!, value || '#000000');
        setState(before => before?.value === value && before.color?.hex === color?.hex && before.color?.alpha === color?.alpha ? before : { value, color });
    }, [value]);
    useLayoutEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    const color = state?.color ?? null;
    const remember = (text: string) => {
        if (!parser.current || !readPickerColor(parser.current, text) || presets.includes(text)) return;
        setRecent(before => [text, ...before.filter(item => item !== text)].slice(0, 8));
    };
    const toggle = (next: boolean) => {
        if (disabled) return;
        if (next) setOriginal(value);
        else { remember(value); if (commitOnClose) onValueCommit?.(value); }
        setOpen(next);
    };
    const commit = (text: string) => { remember(text); onValueCommit?.(text); };
    return <Dialog open={open && !disabled && !!color} onOpenChange={toggle} modal={depth > 0}>
        <div className="mogl-color-field">
            <span ref={parser} aria-hidden="true" className="mogl-visually-hidden" />
            <DialogTrigger asChild><button ref={trigger} type="button" className="mogl-color-swatch" aria-label={label + '色板'} disabled={disabled || !color && !!value.trim()}>
                <span className="mogl-color-preview" style={{ backgroundColor: color ? colorWithAlpha(color.hex, color.alpha) : 'transparent' }} />
            </button></DialogTrigger>
            {!compact && <Input aria-label={label} data-color-text={label} value={draft ?? value} disabled={disabled} aria-invalid={invalid} onFocus={() => { if (!allowInvalidText) toggle(true); }} onChange={event => {
                const next = event.target.value, parsed = parser.current && readPickerColor(parser.current, next);
                if (allowInvalidText || parsed) { onValueChange(next); setDraft(null); setInvalid(false); }
                else { setDraft(next); setInvalid(true); }
            }} onBlur={() => { if (draft !== null) { setDraft(null); setInvalid(false); } else if (color) commit(value); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}
            {!compact && showAlpha && <span className="mogl-color-alpha"><NumericField aria-label={label + '透明度'} value={color ? Math.round(color.alpha * 100) : null} min={0} max={100} step={1} unit="%" disabled={disabled || !color}
                onValueCommit={alpha => { if (color && alpha !== null) { const next = colorWithAlpha(color.hex, alpha / 100); onValueChange(next); commit(next); } }} /></span>}
        </div>
        {open && !disabled && color && <ColorPanel value={state?.value ?? value} color={color} label={label} anchor={trigger} parser={parser} presets={presets} recent={recent} original={original} showAlpha={showAlpha} preferredFormat={format} onValueChange={onValueChange} onValueCommit={commit} />}
    </Dialog>;
}

export function ColorField(props: Omit<ColorPickerProps, 'allowInvalidText' | 'commitOnClose'>) {
    return <ColorPicker {...props} allowInvalidText />;
}

export function AdvancedColorPicker(props: Omit<ColorPickerProps, 'allowInvalidText' | 'commitOnClose'>) {
    return <ColorPicker {...props} value={props.value ?? '#ffffff'} presets={props.presets ?? advancedColorPresets} commitOnClose />;
}
