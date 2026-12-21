import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Button } from '../primitives/button.js';
import { DialogContent } from '../primitives/dialog.js';
import { Input } from '../primitives/input.js';
import { RangeField } from './choice.js';
import { NumericField } from './numeric.js';
import { colorWithAlpha, readPickerColor, type PickerColor } from './color-value.js';
import { formatPickerColor, hsvPicker, pickerFormat, pickerHsv, pickerRgb, type ColorFormat, type HsvColor } from './color-space.js';
import { hasSelectedColorText, normalizeColorClipboardValue } from './color-clipboard.js';
import { useAnchoredPanel } from './useAnchoredPanel.js';

interface EyeDropperWindow extends Window {
    EyeDropper?: new () => { open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }> };
}
interface ColorPanelProps {
    value: string;
    color: PickerColor;
    label: string;
    anchor: RefObject<HTMLButtonElement | null>;
    parser: RefObject<HTMLSpanElement | null>;
    presets: readonly string[];
    recent: readonly string[];
    original: string;
    showAlpha?: boolean;
    preferredFormat?: ColorFormat;
    onValueChange(value: string): void;
    onValueCommit?(value: string): void;
}

export function ColorPanel({ value, color, label, anchor, parser, presets, recent, original, showAlpha = true, preferredFormat, onValueChange, onValueCommit }: ColorPanelProps) {
    const [content, setContent] = useState<HTMLDivElement | null>(null);
    const position = useAnchoredPanel(anchor, content);
    const [hsv, setHsv] = useState(() => pickerHsv(color)), [format, setFormat] = useState<ColorFormat>(() => preferredFormat ?? pickerFormat(value));
    const [draft, setDraft] = useState<string | null>(null), [error, setError] = useState(''), [picking, setPicking] = useState(false);
    const latest = useRef(color), emitted = useRef(value), pointer = useRef<number | null>(null), eye = useRef(new AbortController());
    const native = useRef<HTMLInputElement>(null);
    const rgb = pickerRgb(color);
    useLayoutEffect(() => {
        latest.current = color;
        if (value !== emitted.current) { setHsv(pickerHsv(color)); setFormat(preferredFormat ?? pickerFormat(value)); setDraft(null); setError(''); }
    }, [color, value, preferredFormat]);
    useEffect(() => {
        const controller = new AbortController(); eye.current = controller;
        return () => controller.abort();
    }, []);
    const emit = (next: PickerColor, commit = false, nextFormat = format) => {
        const selected = showAlpha ? next : { ...next, alpha: 1 };
        const text = formatPickerColor(selected, nextFormat);
        latest.current = selected; emitted.current = text; setDraft(null); setError('');
        onValueChange(text);
        if (commit) onValueCommit?.(text);
    };
    const select = (text: string) => {
        const next = parser.current && readPickerColor(parser.current, text);
        if (!next) return;
        setHsv(pickerHsv(next)); emit(next, true);
    };
    const changeHsv = (next: HsvColor, commit = false) => {
        setHsv(next); emit(hsvPicker(next, latest.current.alpha), commit);
    };
    const spectrum = (element: HTMLElement, x: number, y: number) => {
        const rect = element.getBoundingClientRect();
        changeHsv({ ...hsv, s: Math.max(0, Math.min(1, (x - rect.left) / rect.width)), v: Math.max(0, Math.min(1, 1 - (y - rect.top) / rect.height)) });
    };
    const commitText = () => {
        if (draft === null) return;
        const text = /^[0-9a-f]{6}$/i.test(draft.trim()) ? '#' + draft.trim() : draft;
        const next = parser.current && readPickerColor(parser.current, text);
        if (!next) { setDraft(null); setError(''); return; }
        setHsv(pickerHsv(next)); emit(next, true);
    };
    const pickScreen = async () => {
        const Picker = (window as EyeDropperWindow).EyeDropper;
        if (!Picker || picking) return;
        const controller = eye.current;
        setPicking(true); setError('');
        try {
            const result = await new Picker().open({ signal: controller.signal });
            if (!controller.signal.aborted && parser.current) {
                const next = readPickerColor(parser.current, result.sRGBHex);
                if (next) { setFormat('hex'); setHsv(pickerHsv(next)); emit(next, true, 'hex'); }
            }
        } catch (reason) {
            if (!controller.signal.aborted && !(reason instanceof Error && reason.name === 'AbortError')) setError('取色失败，请重试');
        } finally {
            if (!controller.signal.aborted) setPicking(false);
        }
    };
    const swatches = (items: readonly string[], name: string) => <section className="mogl-color-palette" aria-label={name}><h4>{name}</h4><div>{items.map(preset => <button key={preset} type="button" aria-label={name + ' ' + preset} title={preset}
        className="mogl-color-chip" aria-pressed={preset.toLowerCase() === formatPickerColor(color, 'hex').toLowerCase()} style={{ backgroundColor: preset }} onClick={() => select(preset)} />)}</div></section>;
    return <DialogContent ref={setContent} title={'选择' + label} className="mogl-color-panel" style={{ left: position.left, top: position.top, transform: 'none' }} overlayStyle={{ background: 'transparent' }}
        onOpenAutoFocus={event => { if (document.activeElement?.getAttribute('data-color-text') === label) event.preventDefault(); }}
        onPaste={event => {
            const text = event.clipboardData.getData('text/plain');
            const normalized = normalizeColorClipboardValue(text, showAlpha) || text;
            if (!parser.current || !readPickerColor(parser.current, normalized)) return;
            event.preventDefault();
            select(normalized);
        }}
        onCopy={event => {
            if (hasSelectedColorText()) return;
            const text = formatPickerColor(latest.current, format);
            const copied = normalizeColorClipboardValue(text, showAlpha) || normalizeColorClipboardValue(formatPickerColor(latest.current, 'rgb'), showAlpha) || text;
            event.clipboardData.setData('text/plain', copied);
            event.preventDefault();
        }} data-w3d-input-blocking>
        <div className="mogl-color-spectrum" role="group" aria-label="饱和度与明度" style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
            onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); pointer.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); spectrum(event.currentTarget, event.clientX, event.clientY); }}
            onPointerMove={event => { if (pointer.current === event.pointerId) spectrum(event.currentTarget, event.clientX, event.clientY); }}
            onPointerUp={event => { if (pointer.current === event.pointerId) { pointer.current = null; onValueCommit?.(formatPickerColor(latest.current, format)); } }}
            onPointerCancel={() => { pointer.current = null; }} onLostPointerCapture={() => { pointer.current = null; }}>
            <span style={{ left: hsv.s * 100 + '%', top: (1 - hsv.v) * 100 + '%' }} />
        </div>
        <label className="mogl-color-range">色相<RangeField aria-label="色相" className="mogl-color-hue" min={0} max={360} step={1} value={hsv.h} onValueChange={h => changeHsv({ ...hsv, h })} onValueCommit={() => onValueCommit?.(formatPickerColor(latest.current, format))} /></label>
        <label className="mogl-color-range">饱和度<RangeField aria-label="饱和度" min={0} max={100} step={1} value={Math.round(hsv.s * 100)} onValueChange={s => changeHsv({ ...hsv, s: s / 100 })} onValueCommit={() => onValueCommit?.(formatPickerColor(latest.current, format))} /></label>
        <label className="mogl-color-range">明度<RangeField aria-label="明度" min={0} max={100} step={1} value={Math.round(hsv.v * 100)} onValueChange={v => changeHsv({ ...hsv, v: v / 100 })} onValueCommit={() => onValueCommit?.(formatPickerColor(latest.current, format))} /></label>
        {showAlpha && <label className="mogl-color-range">透明度<RangeField aria-label="面板透明度" min={0} max={100} step={1} value={Math.round(color.alpha * 100)} onValueChange={alpha => emit({ ...latest.current, alpha: alpha / 100 })} onValueCommit={() => onValueCommit?.(formatPickerColor(latest.current, format))} /></label>}
        <div className="mogl-color-formats">{(['hex', 'rgb', 'hsl'] as const).map(next => <Button key={next} size="sm" aria-pressed={format === next} onClick={() => { setFormat(next); emit(latest.current, false, next); }}>{next.toUpperCase()}</Button>)}</div>
        <Input aria-label="面板颜色值" value={draft ?? formatPickerColor(color, format)} aria-invalid={!!error} onChange={event => {
            const text = event.target.value; setDraft(text);
            const parsed = parser.current && readPickerColor(parser.current, text);
            setError(parsed ? '' : '支持 HEX、RGB(A)、HSL(A) 和 CSS 色值');
            if (parsed) { setFormat(pickerFormat(text)); setHsv(pickerHsv(parsed)); latest.current = parsed; emitted.current = text; onValueChange(text); }
        }} onBlur={commitText} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
        <div className="mogl-color-rgb">{(['r', 'g', 'b'] as const).map(channel => <label key={channel}>{channel.toUpperCase()}<NumericField aria-label={'颜色通道 ' + channel.toUpperCase()} value={rgb[channel]} min={0} max={255} step={1} onValueCommit={number => {
            if (number === null) return;
            const next = { ...pickerRgb(latest.current), [channel]: number };
            const hex = '#' + [next.r, next.g, next.b].map(value => value.toString(16).padStart(2, '0')).join('');
            const selected = { hex, alpha: latest.current.alpha }; setHsv(pickerHsv(selected)); emit(selected, true);
        }} /></label>)}</div>
        <div className="mogl-color-tools"><Button size="sm" onClick={() => select(original)}><span className="mogl-color-original" style={{ backgroundColor: original }} />恢复原色</Button><Button size="sm" disabled={!('EyeDropper' in window) || picking} onClick={() => { void pickScreen(); }}>{picking ? '正在取色' : '吸管取色'}</Button><Button size="sm" onClick={() => { if (native.current?.showPicker) native.current.showPicker(); else native.current?.click(); }}>手动选择</Button>
            <input ref={native} className="mogl-visually-hidden" tabIndex={-1} type="color" aria-label="手动颜色" value={color.hex} onChange={event => select(colorWithAlpha(event.target.value, latest.current.alpha))} /></div>
        {error && <p className="mogl-field-error" role="alert">{error}</p>}
        {swatches(presets, '预设色板')}{recent.length > 0 && swatches(recent, '最近使用')}
    </DialogContent>;
}
