import { useRef, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { asRecord, mergeConfig, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { CameraNumber, CameraSelect, CameraToggle } from './Fields.js';
import { cameraEventDraft, cameraTarget, placements, presets } from './data.js';

export function CameraEvents({ component, session, runtime, onClose }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; onClose(): void }) {
    const baseline = useRef([component.config.eventConfig, component.config.videoModalStyle]), [draft, setDraft] = useState(() => cameraEventDraft(component.config)), [error, setError] = useState('');
    const style = asRecord(draft.videoModalStyle), disabled = component.locked;
    const save = () => { try { const current = cameraTarget(session, runtime, component.id); if (current.config.eventConfig !== baseline.current[0] || current.config.videoModalStyle !== baseline.current[1]) throw new Error('事件配置已被其他操作修改，请重新打开后编辑'); session.execute({ type: 'update_component', id: component.id, config: draft }); onClose(); } catch (reason) { setError(reason instanceof Error ? reason.message : '事件配置保存失败'); } };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="事件与弹窗配置" description="设置单击、双击的视频操作和弹窗布局，保存后应用到当前摄像头组件。" className="w3dr-camera-events">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-camera-form">{(['click', 'dblclick'] as const).map(trigger => <CameraToggle key={trigger} label={(trigger === 'click' ? '单击' : '双击') + '点位后展示视频'} value={asRecord(asRecord(draft.eventConfig)[trigger]).enabled} disabled={disabled} onChange={enabled => setDraft(previous => mergeConfig(previous, { eventConfig: { [trigger]: { enabled, action: 'openVideo' } } }))} />)}<p className="w3dr-property-message">同时启用时，单击会短暂等待，避免双击重复打开视频。</p>
            <CameraSelect label="视频弹窗样式" value={style.preset} options={presets} disabled={disabled} onChange={preset => setDraft(previous => mergeConfig(previous, { videoModalStyle: { preset } }))} /><CameraSelect label="弹窗显示位置" value={style.placement} options={placements} disabled={disabled} onChange={placement => setDraft(previous => mergeConfig(previous, { videoModalStyle: { placement } }))} />
            <div className="w3dr-camera-grid">{[['width', '视频宽度(px)', 320], ['height', '视频高度(px，0自动)', 0], ['left', '固定位置 X', 0], ['top', '固定位置 Y', 0]].map(([key, label, min]) => <CameraNumber key={String(key)} label={String(label)} value={style[String(key)]} min={Number(min)} disabled={disabled || (['left', 'top'].includes(String(key)) && style.placement !== 'fixed')} onChange={value => setDraft(previous => mergeConfig(previous, { videoModalStyle: { [key]: value } }))} />)}</div>
        </div><div className="w3dr-dialog-actions"><Button onClick={() => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (current) { baseline.current = [current.config.eventConfig, current.config.videoModalStyle]; setDraft(cameraEventDraft(current.config)); setError(''); } }}>重置</Button><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>保存事件与弹窗配置</Button></div>
    </DialogContent></Dialog>;
}
