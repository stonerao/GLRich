import { useState } from 'react';
import { ColorField, FieldRow, Input, NumericField, Select, Textarea } from '@w3d/ui';
import { readDraft, type DraftDomain, type DraftPath, type ProductionDraft } from './data.js';

export interface DraftFields { draft: ProductionDraft; change(domain: DraftDomain, path: DraftPath, value: unknown): void; invalid(key: string, invalid: boolean): void; disabled: boolean }
interface FieldProps extends DraftFields { label: string; domain: DraftDomain; path: DraftPath }
export function DraftText({ label, domain, path, draft, change, disabled, multiline = false, decode, encode }: FieldProps & { multiline?: boolean; decode?(value: unknown): string; encode?(value: string): unknown }) {
    const raw = readDraft(draft, domain, path), value = decode ? decode(raw) : String(raw ?? ''), props = { 'aria-label': label, value, disabled, onChange: (event: { target: { value: string } }) => change(domain, path, encode ? encode(event.target.value) : event.target.value) };
    return <FieldRow label={label}>{multiline ? <Textarea {...props} rows={3} /> : <Input {...props} />}</FieldRow>;
}
export function DraftNumber({ label, domain, path, draft, change, disabled, min, max, step = 0.1 }: FieldProps & { min?: number; max?: number; step?: number }) {
    return <FieldRow label={label}><NumericField aria-label={label} value={Number(readDraft(draft, domain, path))} min={min} max={max} step={step} disabled={disabled} onValueCommit={value => { if (value !== null) change(domain, path, value); }} /></FieldRow>;
}
export function DraftColor({ label, domain, path, draft, change, disabled }: FieldProps) { return <FieldRow label={label}><ColorField label={label} value={String(readDraft(draft, domain, path))} disabled={disabled} onValueChange={value => change(domain, path, value)} /></FieldRow>; }
export function DraftChoice({ label, value, options, disabled, onChange }: { label: string; value: unknown; options: { value: string; label: string }[]; disabled: boolean; onChange(value: string): void }) {
    const current = String(value ?? ''), missing = current !== '' && !options.some(item => item.value === current);
    return <FieldRow label={label}><Select label={label} value={current} disabled={disabled} options={[...(missing ? [{ value: current, label: '当前引用不可用：' + current, disabled: true }] : []), ...options]} onValueChange={onChange} /></FieldRow>;
}
export function DraftJson({ label, domain, path, draft, change, invalid, disabled, optional = false }: FieldProps & { optional?: boolean }) {
    const [text, setText] = useState<string | null>(null), [error, setError] = useState(false), key = domain + ':' + JSON.stringify(path), value = readDraft(draft, domain, path);
    const edit = (raw: string) => { setText(raw); try { const next: unknown = optional && !raw.trim() ? undefined : JSON.parse(raw); change(domain, path, next); setError(false); invalid(key, false); } catch { setError(true); invalid(key, true); } };
    return <FieldRow label={label} hint={optional ? '留空使用模型包围盒；坐标使用 JSON 数组。' : '使用 JSON 数组填写坐标或索引。'}><Textarea aria-label={label} aria-invalid={error} rows={2} disabled={disabled} value={text ?? (value === undefined ? '' : JSON.stringify(value))} onChange={event => edit(event.target.value)} onBlur={() => { if (!error) setText(null); }} /></FieldRow>;
}
