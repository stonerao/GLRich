import { useState } from 'react';
import { Button, ColorField, Dialog, DialogContent, FieldRow } from '@w3d/ui';
import type { Config, W3DComponent, W3DSession } from '../../../core/index.js';
import { CameraNumber, CameraSelect, CameraText, CameraToggle, CameraVector } from '../../camera/Fields.js';
import type { CameraAssets } from '../../camera/Styles.js';
import { ResourcePicker, type AssetPickerRequest } from '../../ResourcePicker.js';
import { markerTarget, markerTypes, saveMarkerType, supportedMarkerImage, type MarkerType } from './data.js';

export type TypeEditMode = 'basic' | 'resource' | 'style';
export function MarkerTypeForm({ component, session, type, baseline, mode: initialMode, assets, onClose, onSaved }: {
    component: W3DComponent; session: W3DSession; type: MarkerType; baseline: unknown; mode: TypeEditMode; assets?: CameraAssets; onClose(): void; onSaved(id: string): void;
}) {
    const [draft, setDraft] = useState<Config>(() => structuredClone(type));
    const [mode, setMode] = useState(initialMode);
    const [picker, setPicker] = useState<AssetPickerRequest | null>(null);
    const [error, setError] = useState('');
    const update = (patch: Config) => { setDraft(value => ({ ...value, ...patch })); setError(''); };
    const disabled = component.locked;
    const save = () => {
        try { const id = saveMarkerType(session, component.id, type.id, draft, baseline); onSaved(id); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '类型保存失败'); }
    };
    return <><Dialog open={!picker} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="编辑点位类型" className="w3dr-marker-form">
        <div className="w3dr-device-actions">{(['basic', 'resource', 'style'] as const).map(value => <Button key={value} aria-pressed={mode === value} onClick={() => setMode(value)}>{({ basic: '基础信息', resource: '绑定资源', style: '样式参数' })[value]}</Button>)}</div>
        {mode === 'basic' && <><CameraText label="类型 ID" value={draft.id} disabled={disabled} onChange={id => update({ id })} /><CameraText label="类型名称" value={draft.name} disabled={disabled} onChange={name => update({ name })} /><CameraToggle label="类型可见" value={draft.visible} disabled={disabled} onChange={visible => update({ visible })} /></>}
        {mode === 'resource' && <><CameraSelect label="类型资源种类" value={draft.resourceType} disabled={disabled} options={ [['image', '静态图'], ['model', '模型']] } onChange={resourceType => update({ resourceType })} /><CameraText label="类型资源 URL" value={draft.resourceUrl} disabled={disabled} onChange={resourceUrl => update({ resourceUrl })} /><Button disabled={disabled} onClick={() => setPicker({ field: 'resourceUrl', label: '点位类型资源', category: draft.resourceType === 'model' ? 'model' : 'image', currentValue: String(draft.resourceUrl || '') })}>从资源库选择</Button></>}
        {mode === 'style' && <><FieldRow label="类型颜色"><ColorField label="类型颜色" value={String(draft.color || '')} disabled={disabled} onValueChange={color => update({ color })} /></FieldRow><CameraNumber label="基础尺寸" value={draft.size} disabled={disabled} onChange={size => update({ size })} /><CameraNumber label="基础缩放" value={draft.scale} disabled={disabled} onChange={scale => update({ scale })} /><CameraVector label="类型偏移" value={draft.offset} disabled={disabled} onChange={offset => update({ offset })} /></>}
        {error && <p className="w3dr-error" role="alert">{error}</p>}
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>取消类型编辑</Button><Button variant="primary" disabled={disabled} onClick={save}>保存类型</Button></div>
    </DialogContent></Dialog>{picker && <ResourcePicker request={picker} projectId={assets?.projectId || ''} host={assets?.host} assetUrlResolver={assets?.assetUrlResolver} onClose={() => setPicker(null)} onConfirm={asset => {
        const current = markerTarget(session, component.id);
        if (!markerTypes(current.config).some(row => row.id === type.id)) throw new Error('类型已移除');
        if (draft.resourceType !== 'model' && !supportedMarkerImage(asset.url)) throw new Error('静态图仅支持 jpg/png/webp/gif/bmp/svg 等图片格式');
        update({ resourceUrl: asset.url }); setPicker(null);
    }} />}</>;
}
