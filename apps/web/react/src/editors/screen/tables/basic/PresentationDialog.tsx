import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import type { EditFailure } from './GuardedInput';

const types = [
    { value: 'source', label: '跟随原列' }, { value: 'text', label: '文本' }, { value: 'number', label: '数字' },
    { value: 'badge', label: '状态标签' }, { value: 'action', label: '行操作按钮' },
    { value: 'image', label: '图片' }, { value: 'resource', label: '资源链接' },
];
const tones = [{ value: 'neutral', label: '中性' }, { value: 'success', label: '成功' }, { value: 'warning', label: '警告' }, { value: 'danger', label: '危险' }, { value: 'accent', label: '强调' }];

export function PresentationDialog({ field, value, current, save, close, disabled }: { field: string; value: unknown; current: unknown; save: (patch: DataRecord | null, reviewed: boolean) => EditFailure | null; close(): void; disabled?: boolean }) {
    const [initial] = useState(() => ({ ...record(value) })), [draft, setDraft] = useState<DataRecord>(() => ({ ...initial, kind: initial.kind || 'source' }));
    const [changed, setChanged] = useState<string[]>([]), [error, setError] = useState<EditFailure | null>(null), [discard, setDiscard] = useState(false);
    const kind = String(draft.kind), supported = types.some(item => item.value === kind), options = supported ? types : [...types, { value: kind, label: '当前未支持：' + kind }];
    const precision = draft.precision === undefined || draft.precision === null ? 'auto' : String(draft.precision), precisions = [{ value: 'auto', label: '保留来源' }, ...Array.from({ length: 13 }, (_, index) => ({ value: String(index), label: String(index) }))];
    if (!precisions.some(item => item.value === precision)) precisions.push({ value: precision, label: '当前：' + precision });
    const tone = String(draft.tone || 'neutral'), toneOptions = tones.some(item => item.value === tone) ? tones : [...tones, { value: tone, label: '当前：' + tone }];
    const resourceLabel = kind === 'image' ? '图片替代文字' : '链接文字';
    const update = (key: string, next: unknown) => { if (disabled) return; setDraft(value => ({ ...value, [key]: next })); setChanged(value => value.includes(key) ? value : [...value, key]); setError(null); };
    const attempt = (reviewed: boolean) => {
        if (disabled) return;
        if (!changed.length) { close(); return; }
        const patch = kind === 'source' ? null : Object.fromEntries(['kind', ...changed.filter(key => key !== 'kind')].map(key => [key, draft[key]]));
        const result = save(patch, reviewed); if (result) setError(result); else close();
    };
    const requestClose = () => { if (changed.length) setDiscard(true); else close(); };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title={'配置列显示：' + field} description="使用可保存的 React 显示配置；跟随原列时保留现有来源行为。">
        <FieldRow label="显示方式"><Select label={'列显示方式 ' + field} value={kind} options={options} disabled={disabled} onValueChange={value => update('kind', value)} /></FieldRow>
        {['text', 'number', 'badge'].includes(kind) && <><FieldRow label="前缀"><Input aria-label={'列前缀 ' + field} value={String(draft.prefix ?? '')} disabled={disabled} onChange={event => update('prefix', event.target.value)} /></FieldRow><FieldRow label="后缀"><Input aria-label={'列后缀 ' + field} value={String(draft.suffix ?? '')} disabled={disabled} onChange={event => update('suffix', event.target.value)} /></FieldRow></>}
        {kind === 'number' && <><FieldRow label="小数位"><Select label={'列小数位 ' + field} value={precision} options={precisions} disabled={disabled} onValueChange={value => update('precision', value === 'auto' ? null : Number(value))} /></FieldRow><label><Checkbox checked={draft.grouping === true} disabled={disabled} onCheckedChange={value => update('grouping', value === true)} />千分位</label><p className="muted">无法安全转换为数字的值保留来源文本。</p></>}
        {kind === 'badge' && <FieldRow label="标签颜色"><Select label={'标签颜色 ' + field} value={tone} options={toneOptions} disabled={disabled} onValueChange={value => update('tone', value)} /></FieldRow>}
        {kind === 'action' && <><FieldRow label="按钮文字"><Input aria-label={'列按钮文字 ' + field} value={String(draft.label ?? '')} disabled={disabled} placeholder="留空使用当前单元格文本" onChange={event => update('label', event.target.value)} /></FieldRow><p className="muted">点击触发表格已有的行点击事件；编辑状态下不触发。</p></>}
        {(kind === 'image' || kind === 'resource') && <>
            <FieldRow label={resourceLabel}><Input aria-label={resourceLabel + ' ' + field} value={String(draft.label ?? '')} maxLength={128} disabled={disabled} onChange={event => update('label', event.target.value)} /></FieldRow>
            <p className="muted">该列的每一行使用当前单元格提供的资源地址。</p>
        </>}
        {disabled && <p role="status" className="muted">当前表格不可编辑，草稿会保留；恢复编辑后可继续应用。</p>}
        {!supported && <p role="status" className="muted">当前显示类型暂不支持，请先选择一种可用的显示方式。</p>}
        {supported && kind !== 'source' && <p className="muted">本列显示优先使用这里的配置；旧列代码仍保留在来源中。</p>}
        {error && <div><p role="alert" className="form-error">{error.message}</p>{error.retry && <><p className="muted">当前显示方式：{String(record(current).kind || '跟随原列')}；草稿仍保留。</p><Button size="sm" variant="secondary" disabled={disabled} onClick={() => attempt(true)}>按当前配置应用</Button></>}</div>}
        <div className="dialog-actions"><Button onClick={requestClose}>取消</Button><Button variant="primary" disabled={disabled || !supported} onClick={() => attempt(false)}>应用列显示</Button></div>
    </DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃列显示草稿" description="未应用的列显示配置将被丢弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃草稿</Button></div></DialogContent></Dialog>}</>;
}
