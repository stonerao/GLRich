import { useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import { CameraToggle, CameraVector } from '../../camera/Fields.js';
import type { MarkerBulkOperation } from './operations.js';
import type { MarkerPoint, MarkerType } from './data.js';

export interface MarkerBulkDraft { offset: number[]; target: string; type: string; scale: string; color: string; styleOffset: number[]; enableOffset: boolean }
export function MarkerBulk({ points, types, checked, disabled, apply, draft, onDraft }: { points: MarkerPoint[]; types: MarkerType[]; checked: string[]; disabled: boolean; apply(label: string, ids: string[], operation: MarkerBulkOperation): void; draft: MarkerBulkDraft; onDraft: Dispatch<SetStateAction<MarkerBulkDraft>> }) {
    const { offset, target, type, scale, color, styleOffset, enableOffset } = draft;
    const update = (patch: Partial<MarkerBulkDraft>) => onDraft(previous => ({ ...previous, ...patch }));
    const [confirm, setConfirm] = useState<{ label: string; ids: string[]; operation: MarkerBulkOperation } | null>(null);
    const targets = points.filter(point => type === 'all' || point.typeId === type).map(point => point.id);
    const chosen = types.some(row => row.id === target) ? target : '';
    return <section className="w3dr-marker-bulk" aria-label="批量点位操作">
        <h4>勾选点位 · {checked.length} 个</h4><CameraVector label="勾选移动" value={offset} disabled={disabled} onChange={value => update({ offset: value as number[] })} />
        <div className="w3dr-device-actions"><Button disabled={disabled || !checked.length} onClick={() => setConfirm({ label: `移动勾选的 ${checked.length} 个点位`, ids: checked, operation: { kind: 'move', offset } })}>勾选批量移动</Button><Select label="勾选目标类型" placeholder="请选择目标类型" value={chosen} disabled={disabled || !types.length} options={types.map(type => ({ value: type.id, label: type.name }))} onValueChange={target => update({ target })} /><Button disabled={disabled || !checked.length || !chosen} onClick={() => setConfirm({ label: `修改勾选的 ${checked.length} 个点位类型`, ids: checked, operation: { kind: 'type', typeId: chosen } })}>勾选改类型</Button></div>
        <div className="w3dr-device-actions"><Button disabled={disabled || !checked.length} onClick={() => apply('勾选设为可见', checked, { kind: 'visible', visible: true })}>勾选设为可见</Button><Button disabled={disabled || !checked.length} onClick={() => apply('勾选设为隐藏', checked, { kind: 'visible', visible: false })}>勾选设为隐藏</Button><Button variant="danger" disabled={disabled || !checked.length} onClick={() => setConfirm({ label: `删除勾选的 ${checked.length} 个点位`, ids: checked, operation: { kind: 'remove' } })}>删除勾选</Button></div>
        <details><summary>按类型批量覆盖</summary><FieldRow label="目标类型"><Select label="批量样式目标类型" value={type} disabled={disabled} options={[{ value: 'all', label: '全部类型' }, ...types.map(row => ({ value: row.id, label: row.name }))]} onValueChange={type => update({ type })} /></FieldRow><p>命中 {targets.length} 个点位</p>
            <FieldRow label="缩放覆盖" hint="留空保持现值"><Input aria-label="批量缩放覆盖" value={scale} disabled={disabled} onChange={event => update({ scale: event.target.value })} /></FieldRow><FieldRow label="颜色覆盖" hint="留空保持现值"><Input aria-label="批量颜色覆盖" value={color} disabled={disabled} onChange={event => update({ color: event.target.value })} /></FieldRow><CameraVector label="批量样式偏移" value={styleOffset} disabled={disabled} onChange={value => update({ styleOffset: value as number[] })} /><CameraToggle label="应用偏移覆盖" value={enableOffset} disabled={disabled} onChange={enableOffset => update({ enableOffset })} />
            <div className="w3dr-device-actions"><Button disabled={disabled} onClick={() => apply('应用批量样式覆盖', targets, { kind: 'overrides', scale, color, offset: enableOffset ? styleOffset : null })}>应用批量覆盖</Button>{(['scale', 'color', 'offset'] as const).map(field => <Button key={field} disabled={disabled} onClick={() => apply('清空批量' + ({ scale: '缩放', color: '颜色', offset: '偏移' })[field] + '覆盖', targets, { kind: 'clear', field })}>清空{({ scale: '缩放', color: '颜色', offset: '偏移' })[field]}覆盖</Button>)}</div>
        </details>
        {confirm && <Dialog open onOpenChange={open => { if (!open) setConfirm(null); }}><DialogContent title="确认批量操作" description={confirm.label}><div className="w3dr-dialog-actions"><Button onClick={() => setConfirm(null)}>取消批量操作</Button><Button disabled={disabled} variant="primary" onClick={() => { apply(confirm.label, confirm.ids, confirm.operation); setConfirm(null); }}>确认批量操作</Button></div></DialogContent></Dialog>}
    </section>;
}
