import { useState } from 'react';
import { Badge, Button, Dialog, DialogContent, EmptyState, Input } from '@w3d/ui';
import { asRecord, type Config, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { cameraViewId as idOf, identifiedCameraViews as identified, capturedView, viewCamera, viewProjection } from './views.js';

const getViews = (session: W3DSession): Config[] => {
    const views = asRecord(session.getSnapshot().document.ui).cameraViews; return Array.isArray(views) ? views as Config[] : [];
};
export function CameraViewManager({ session, getRuntime, onClose }: { session: W3DSession; getRuntime: () => W3DRuntime | null; onClose: () => void }) {
    const document = session.getSnapshot().document, ui = asRecord(document.ui), currentId = ui.currentCameraViewId === null || ui.currentCameraViewId === undefined ? null : String(ui.currentCameraViewId);
    const camera = asRecord(document.scene.camera);
    const views = [...getViews(session)].sort((a, b) => Number(b.timestamp ?? b.createdAt ?? 0) - Number(a.timestamp ?? a.createdAt ?? 0));
    const [error, setError] = useState(''), [renameId, setRenameId] = useState<string | null>(null), [name, setName] = useState(''), [removeId, setRemoveId] = useState<string | null>(null);
    const execute = (action: () => void) => { try { action(); setError(''); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : '更新视角失败'); return false; } };
    const currentViewId = () => { const id = asRecord(session.getSnapshot().document.ui).currentCameraViewId; return id === null || id === undefined ? null : String(id); };
    const saveCurrent = () => execute(() => {
        const runtime = getRuntime(); if (!runtime?.getScene()) throw new Error('当前场景相机未就绪，无法保存视角');
        const snapshot = runtime.captureCamera(), list = getViews(session), view = capturedView(snapshot, list.length);
        session.execute({ type: 'update_camera_views', views: identified([...list, view]), currentViewId: idOf(view), camera: asRecord(snapshot.camera), controls: asRecord(snapshot.controls) });
    });
    const apply = (id: string) => execute(() => {
        const list = getViews(session), view = list.find(view => idOf(view) === id); if (!view) throw new Error('视角已移除，请重新选择。');
        const patch = viewCamera(view, asRecord(session.getSnapshot().document.scene.camera));
        session.execute({ type: 'update_camera_views', views: identified(list), currentViewId: id, camera: asRecord(patch.camera), controls: asRecord(patch.controls) });
    });
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent className="w3dr-camera-manager" title="视角管理器" description="保存当前相机或应用已有视角。修改保存在工程草稿中，可撤销。">
        <div className="w3dr-camera-actions"><span>{views.length} 个视角</span><Button variant="primary" onClick={saveCurrent}>保存当前视角</Button></div>
        {error && <p className="w3dr-error" role="alert">{error}</p>}
        {!views.length ? <EmptyState title="暂无视角" description="调整场景相机后，保存当前视角。" /> : <div className="w3dr-camera-view-list" role="list" aria-label="工程视角">
            {views.map(view => <div key={idOf(view)} className={'w3dr-camera-view' + (currentId === idOf(view) ? ' is-current' : '')} role="listitem">
                <button className="w3dr-camera-view-target" aria-label={'应用视角 ' + String(view.name)} aria-pressed={currentId === idOf(view)} onClick={() => apply(idOf(view))}><strong>{String(view.name || '未命名视角')}</strong><span>{viewProjection(view, camera) === 'perspective' ? '透视' : '正交'} · {view.timestamp !== undefined || view.createdAt !== undefined ? new Date(Number(view.timestamp ?? view.createdAt)).toLocaleString('zh-CN') : '时间未记录'}</span></button>
                {currentId === idOf(view) && <Badge tone="accent">当前视角</Badge>}
                <div className="w3dr-point-actions"><Button size="sm" onClick={() => apply(idOf(view))}>应用</Button><Button size="sm" onClick={() => { setRenameId(idOf(view)); setName(String(view.name || '')); setError(''); }}>重命名</Button><Button size="sm" variant="danger" onClick={() => { setRemoveId(idOf(view)); setError(''); }}>删除</Button></div>
            </div>)}
        </div>}
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>关闭</Button></div>
        <Dialog open={renameId !== null} onOpenChange={open => { if (!open) setRenameId(null); }}><DialogContent title="重命名视角" description="输入新的视角名称，确认后保存到草稿。"><Input autoFocus aria-label="视角名称" value={name} onChange={event => setName(event.target.value)} />{error && <p className="w3dr-error" role="alert">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={() => setRenameId(null)}>取消</Button><Button variant="primary" onClick={() => {
            if (execute(() => { if (!name.trim()) throw new Error('视角名称不能为空'); const list = getViews(session); if (!list.some(view => idOf(view) === renameId)) throw new Error('视角已移除，请重新选择。'); session.execute({ type: 'update_camera_views', views: identified(list).map(view => idOf(view) === renameId ? { ...view, name: name.trim() } : view), currentViewId: currentViewId() }); })) setRenameId(null);
        }}>确认</Button></div></DialogContent></Dialog>
        <Dialog open={removeId !== null} onOpenChange={open => { if (!open) setRemoveId(null); }}><DialogContent title="删除视角" description={'确定删除“' + String(views.find(view => idOf(view) === removeId)?.name || '此视角') + '”？删除可撤销。'}><div className="w3dr-dialog-actions"><Button onClick={() => setRemoveId(null)}>取消</Button><Button variant="danger" onClick={() => {
            if (execute(() => session.execute({ type: 'update_camera_views', views: identified(getViews(session).filter(view => idOf(view) !== removeId)), currentViewId: currentViewId() === removeId ? null : currentViewId() }))) setRemoveId(null);
        }}>确认删除</Button></div></DialogContent></Dialog>
    </DialogContent></Dialog>;
}
