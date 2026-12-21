import { useState } from 'react';
import { Button, ColorField, Dialog, DialogContent, FieldRow, NumericField } from '@w3d/ui';
import type { Config, W3DComponent, W3DSession } from '../../../core/index.js';
import { CameraSelect, CameraText, CameraToggle, CameraVector } from '../../camera/Fields.js';
import { saveMarkerPoint, type MarkerPoint, type MarkerType } from './data.js';

export function MarkerPointForm({ component, session, point, baseline, types, onClose, onSaved }: {
    component: W3DComponent; session: W3DSession; point: MarkerPoint; baseline: unknown; types: MarkerType[]; onClose(): void; onSaved(id: string): void;
}) {
    const [draft, setDraft] = useState<Config>(() => structuredClone(point));
    const [error, setError] = useState('');
    const update = (patch: Config) => { setDraft(value => ({ ...value, ...patch })); setError(''); };
    const disabled = component.locked;
    const save = () => {
        try { const id = saveMarkerPoint(session, component.id, point.id, draft, baseline); onSaved(id); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '点位保存失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑点位" className="w3dr-marker-form">
        <CameraText label="点位 ID" value={draft.id} disabled={disabled} onChange={id => update({ id })} />
        <CameraText label="点位名称" value={draft.name} disabled={disabled} onChange={name => update({ name })} />
        <CameraSelect label="点位所属类型" value={draft.typeId} disabled={disabled} options={types.map(type => [type.id, type.name])} onChange={typeId => update({ typeId })} />
        <CameraVector label="点位坐标" value={draft.position} disabled={disabled} onChange={position => update({ position })} />
        <FieldRow label="缩放覆盖" hint="留空使用类型缩放"><NumericField aria-label="点位缩放覆盖" nullable value={draft.scale as number | null} disabled={disabled} step={0.1} onValueCommit={scale => update({ scale })} /></FieldRow>
        <FieldRow label="颜色覆盖" hint="留空使用类型颜色"><ColorField label="点位颜色覆盖" value={String(draft.color || '')} disabled={disabled} onValueChange={color => update({ color })} /></FieldRow>
        <CameraToggle label="点位可见" value={draft.visible} disabled={disabled} onChange={visible => update({ visible })} />
        {error && <p className="w3dr-error" role="alert">{error}</p>}
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>取消点位编辑</Button><Button variant="primary" disabled={disabled} onClick={save}>保存点位</Button></div>
    </DialogContent></Dialog>;
}
