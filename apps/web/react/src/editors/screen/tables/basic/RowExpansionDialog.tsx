import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import { record } from '@w3d/screen-core';
import type { EditFailure } from './GuardedInput';

interface Field { key: string; title: string; available: boolean }

export function RowExpansionDialog({ value, fields, disabled, save, close }: { value: unknown; fields: Field[]; disabled?: boolean; save(mode: 'source' | 'fields', fields: string[], reviewed: boolean): EditFailure | null; close(): void }) {
    const [initial] = useState(() => record(value)), [mode, setMode] = useState<'source' | 'fields'>(initial.mode === 'fields' ? 'fields' : 'source');
    const [chosen, setChosen] = useState<string[]>(() => Array.isArray(initial.fields) ? initial.fields.filter((field): field is string => typeof field === 'string') : []);
    const [changed, setChanged] = useState(false), [error, setError] = useState<EditFailure | null>(null), [discard, setDiscard] = useState(false);
    const shown = [...fields, ...chosen.filter(key => !fields.some(field => field.key === key)).map(key => ({ key, title: key, available: false }))];
    const attempt = (reviewed: boolean) => {
        if (disabled) return;
        if (!changed) { close(); return; }
        if (mode === 'fields' && (!chosen.length || chosen.length > 32 || new Set(chosen).size !== chosen.length || chosen.some(key => !fields.some(field => field.key === key && field.available)))) {
            setError({ message: '请选择 1 至 32 个当前可用且不重复的数据字段。', retry: false }); return;
        }
        const result = save(mode, chosen, reviewed); if (result) setError(result); else close();
    };
    const requestClose = () => { if (changed) setDiscard(true); else close(); };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title="配置展开行内容" description="选择字段详情可替换旧展开内容，旧代码仍保留。">
        <FieldRow label="展开方式"><Select label="展开行显示方式" value={mode} disabled={disabled} options={[{ value: 'source', label: '跟随原列' }, { value: 'fields', label: '字段详情' }]} onValueChange={value => { if (!disabled) { setMode(value as 'source' | 'fields'); setChanged(true); setError(null); } }} /></FieldRow>
        {mode === 'fields' && <><p className="muted">按选择顺序展示当前表格的数据字段。</p>{shown.map(field => <label key={field.key}><Checkbox aria-label={'展开字段 ' + field.key} checked={chosen.includes(field.key)} disabled={disabled || !field.available && !chosen.includes(field.key)} onCheckedChange={value => { if (disabled) return; setChosen(current => value === true ? [...current, field.key] : current.filter(key => key !== field.key)); setChanged(true); setError(null); }} />{field.title}（{field.key}）{!field.available && '：当前不可用'}</label>)}</>}
        {disabled && <p role="status" className="muted">当前表格不可编辑，草稿会保留；恢复编辑后可继续应用。</p>}
        {error && <div><p role="alert" className="form-error">{error.message}</p>{error.retry && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => attempt(true)}>按当前配置应用</Button>}</div>}
        <div className="dialog-actions"><Button onClick={requestClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => attempt(false)}>应用展开内容</Button></div>
    </DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃展开内容草稿" description="未应用的展开配置将被丢弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃草稿</Button></div></DialogContent></Dialog>}</>;
}
