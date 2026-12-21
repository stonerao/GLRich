import { useLayoutEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTrigger } from '../../primitives/dialog.js';
import { DEFAULT_PRESETS, type ColorValue, type ColorPickerDisplay, type ColorPickerMode, type ColorPickerSize } from '../paint-value.js';
import type { ColorFormat } from '../color-space.js';
import { useAnchoredPanel } from '../useAnchoredPanel.js';
import { useOverlayDepth } from '../../provider.js';
import { PaintPanel } from './Panel.js';
import { paintPreview } from './model.js';

export type { ColorValue, GradientColor } from '../paint-value.js';
export interface PaintPickerProps {
    value?: ColorValue;
    onValueChange(value: ColorValue): void;
    onValueCommit?(value: ColorValue): void;
    mode?: ColorPickerMode;
    display?: ColorPickerDisplay;
    showAlpha?: boolean;
    presets?: readonly string[];
    size?: ColorPickerSize;
    disabled?: boolean;
    label?: string;
    title?: string;
    format?: ColorFormat;
}

export function PaintPicker({ value = '#1890ff', onValueChange, onValueCommit, mode = 'simple', display = 'popover', showAlpha = true, presets = DEFAULT_PRESETS, size = 'small', disabled, label = '颜色', title = '选择颜色', format = 'hex' }: PaintPickerProps) {
    const depth = useOverlayDepth();
    const anchor = useRef<HTMLButtonElement>(null), base = useRef(value);
    const [open, setOpen] = useState(false), [draft, setDraft] = useState<ColorValue>(value), [content, setContent] = useState<HTMLDivElement | null>(null);
    const position = useAnchoredPanel(anchor, content, display === 'popover');
    useLayoutEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    useLayoutEffect(() => {
        if (open && value !== base.current) {
            base.current = value;
            setDraft(value);
        }
    }, [open, value]);
    const change = (next: unknown) => {
        setDraft(next as ColorValue);
        if (display !== 'modal') onValueChange(next as ColorValue);
    };
    const panel = <PaintPanel value={display === 'modal' ? draft : value} onValueChange={change} label={label}
        mode={mode} showAlpha={showAlpha} presets={presets} disabled={disabled} format={format}
        onConfirm={display === 'inline' ? undefined : () => {
            if (display === 'modal') onValueChange(draft);
            onValueCommit?.(display === 'modal' ? draft : value);
            setOpen(false);
        }} onCancel={display === 'inline' ? undefined : () => setOpen(false)} />;
    if (display === 'inline') return panel;
    return (
        <Dialog modal={display === 'modal' || depth > 0} open={open && !disabled} onOpenChange={next => {
            if (disabled) return;
            if (next) { base.current = value; setDraft(value); }
            setOpen(next);
        }}>
            <DialogTrigger asChild>
                <button ref={anchor} type="button" className="mogl-paint-trigger" data-size={size} disabled={disabled} aria-label={label + '色板'}>
                    <span style={{ background: paintPreview(value) }} />
                </button>
            </DialogTrigger>
            {open && !disabled && <DialogContent ref={setContent} title={title} className="mogl-paint-dialog"
                overlayStyle={display === 'popover' ? { background: 'transparent' } : undefined}
                style={display === 'popover' ? { ...position, transform: 'none' } : undefined}
                onInteractOutside={event => { if (display === 'modal') event.preventDefault(); }}>
                {panel}
            </DialogContent>}
        </Dialog>
    );
}
