import { useRef, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { AssetHost } from '@w3d/contracts';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ResourcePicker, type AssetPickerRequest } from '../ResourcePicker.js';
import { CameraNumber, CameraSelect, CameraText, CameraToggle, CameraVector } from './Fields.js';
import { cameraTarget, records, styleDraft, styles } from './data.js';

export interface CameraAssets { projectId: string; host?: AssetHost; assetUrlResolver?: unknown }
export function CameraStyles({ component, session, runtime, assets, onClose }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: CameraAssets; onClose(): void }) {
    const entries = styles(component.config), first = entries[0], [selected, setSelected] = useState<string | null>(first?.id ?? null), [draft, setDraft] = useState(() => styleDraft(first?.value || {}, first?.id || 'default')), [error, setError] = useState(''), [picker, setPicker] = useState<AssetPickerRequest | null>(null), baseline = useRef([component.config.types, component.config.typeStyles]), disabled = component.locked;
    const select = (id: string) => { const entry = entries.find(value => value.id === id); if (entry) { setSelected(id); setDraft(styleDraft(entry.value, id)); setError(''); } };
    const update = (patch: Config) => { setDraft(previous => mergeConfig(previous, patch)); setError(''); };
    const apply = (remove = false) => {
        try {
            const current = cameraTarget(session, runtime, component.id);
            if (current.config.types !== baseline.current[0] || current.config.typeStyles !== baseline.current[1]) throw new Error('摄像头样式已被其他操作修改，请重新打开后编辑');
            const id = String(draft.id ?? '').trim(), latest = styles(current.config);
            if (!remove && !id) throw new Error('样式 type 不能为空');
            if (!remove && latest.some(value => value.id === id && value.id !== selected)) throw new Error('样式 type 重复：' + id);
            const next = latest.filter(value => value.id !== selected); if (!remove) next.push({ id, value: { ...draft, id } });
            const points = records(current.config.points).map(point => !remove && selected !== null && selected !== id && String(point.type ?? point.typeId ?? 'default') === selected ? { ...point, type: id } : point);
            session.execute({ type: 'update_camera_styles', id: component.id, typeStyles: Object.fromEntries(next.map(value => [value.id, value.value])), points });
            const config = session.getSnapshot().document.components.find(value => value.id === component.id)!.config; baseline.current = [config.types, config.typeStyles];
            if (remove) { const entry = next[0]; setSelected(entry?.id ?? null); setDraft(styleDraft(entry?.value || {}, entry?.id || 'default')); }
            else { setSelected(id); setDraft(styleDraft({ ...draft, id }, id)); }
            setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '摄像头样式保存失败'); }
    };
    return <><Dialog open={picker === null} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="摄像头样式编辑" description="图片、模型和名称样式先保留在草稿中。重命名会同步点位 type；删除后相关点位使用默认样式。" className="w3dr-camera-manager">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-camera-layout"><aside className="w3dr-camera-side"><Button size="sm" disabled={disabled} onClick={() => { let n = entries.length + 1; while (entries.some(value => value.id === 'camera_style_' + n)) n++; const id = entries.length ? 'camera_style_' + n : 'default'; setSelected(null); setDraft(styleDraft({}, id)); setError(''); }}>新增样式</Button><div className="w3dr-camera-list">{entries.map(entry => <Button size="sm" key={entry.id} aria-pressed={selected === entry.id} onClick={() => select(entry.id)}>{String(entry.value.name || entry.id)} · {entry.id}</Button>)}</div></aside>
            <div className="w3dr-camera-form"><div className="w3dr-camera-grid"><CameraText label="样式 type" value={draft.id} disabled={disabled} onChange={id => update({ id })} /><CameraText label="样式名称" value={draft.name} disabled={disabled} onChange={name => update({ name })} /></div><CameraToggle label="显示点位名称" value={asRecord(draft.label).enabled} disabled={disabled} onChange={enabled => update({ label: { enabled } })} />
                {(['image', 'model'] as const).map(section => { const value = asRecord(draft[section]), label = section === 'image' ? '图片' : '模型'; return <fieldset className="w3dr-camera-section" key={section}><legend>{label}样式</legend><CameraToggle label={'启用' + label} value={value.enabled} disabled={disabled} onChange={enabled => update({ [section]: { enabled } })} /><div className="w3dr-camera-url"><CameraText label={label + ' URL'} value={value.url} disabled={disabled} onChange={url => update({ [section]: { url } })} /><Button size="sm" disabled={disabled} onClick={() => setPicker({ field: section, category: section, label: label + '资源', currentValue: String(value.url || '') })}>{'选择' + label + '资源'}</Button></div>
                    {section === 'image' ? <><CameraSelect label="图片类型" value={value.renderMode} options={ [['sprite', 'Sprite'], ['plane', 'Plane']] } disabled={disabled} onChange={renderMode => update({ image: { renderMode } })} /><CameraNumber label="图片大小" value={value.size} disabled={disabled} onChange={size => update({ image: { size } })} /><CameraVector label="Sprite Center" value={value.center} fallback={[0.5, 0]} disabled={disabled || value.renderMode !== 'sprite'} onChange={center => update({ image: { center } })} /></> : <><div className="w3dr-camera-grid"><CameraNumber label="拟合尺寸" value={value.fitSize} disabled={disabled} onChange={fitSize => update({ model: { fitSize } })} /><CameraNumber label="模型缩放" value={value.scale} disabled={disabled} onChange={scale => update({ model: { scale } })} /></div><CameraVector label="模型旋转" value={value.rotation} disabled={disabled} onChange={rotation => update({ model: { rotation } })} /></>}
                    <CameraVector label={label + '偏移'} value={value.offset} disabled={disabled} onChange={offset => update({ [section]: { offset } })} /></fieldset>; })}
                <div className="w3dr-dialog-actions"><Button onClick={() => selected ? select(selected) : setDraft(styleDraft({}, 'default'))}>重置</Button><Button variant="danger" disabled={disabled || selected === null} onClick={() => apply(true)}>删除样式</Button><Button variant="primary" disabled={disabled} onClick={() => apply()}>保存样式</Button></div>
            </div></div><div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭样式编辑</Button></div>
    </DialogContent></Dialog>{picker && <ResourcePicker request={picker} projectId={assets?.projectId || ''} host={assets?.host} assetUrlResolver={assets?.assetUrlResolver} onClose={() => setPicker(null)} onConfirm={asset => { cameraTarget(session, runtime, component.id); if (session.getSnapshot().document.components.find(item => item.id === component.id)?.locked) throw new Error('请先解锁摄像头组件'); update({ [picker.field]: { url: asset.url } }); setPicker(null); }} />}</>;
}
