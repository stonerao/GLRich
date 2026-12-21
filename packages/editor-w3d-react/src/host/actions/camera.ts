import { asRecord, type Config, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { cameraViewId, capturedView, identifiedCameraViews, vectorObject, viewCamera } from '../../ui/scene/camera/views.js';

export function executeCameraViewCommand(session: W3DSession, input: Config, runtime: W3DRuntime | null) {
    const snapshot = session.getSnapshot(), ui = asRecord(snapshot.document.ui), camera = asRecord(snapshot.document.scene.camera);
    const raw = Array.isArray(ui.cameraViews) ? ui.cameraViews as Config[] : [], views = identifiedCameraViews(raw);
    const currentViewId = ui.currentCameraViewId === undefined || ui.currentCameraViewId === null ? null : String(ui.currentCameraViewId);
    const operation = String(input.operation || input.action || 'list').trim().toLowerCase();
    if (operation === 'list') return { success: true, data: { views, currentViewId } };
    const write = (list: Config[], id: string | null, patch: Config = {}) => session.executeMany([{ type: 'update_camera_views', views: list, currentViewId: id, ...(patch.camera ? { camera: asRecord(patch.camera), controls: asRecord(patch.controls) } : {}) }]);
    if (operation === 'save') {
        if (!runtime?.getScene()) throw new Error('当前场景相机未就绪，无法保存视角');
        const captured = runtime.captureCamera(), view = capturedView(captured, views.length);
        view.name = String(input.name || view.name);
        return { success: true, changed: write([...views, view], cameraViewId(view), captured), persisted: false, data: view };
    }
    const id = String(input.viewId ?? input.id ?? '').trim(), name = String(input.name || '').trim();
    const candidates = views.filter(view => id ? cameraViewId(view) === id : name && String(view.name || '') === name);
    if (candidates.length !== 1) throw new Error(candidates.length > 1 ? '视角名称不唯一，请明确目标视角' : '目标视角不存在');
    const view = candidates[0], index = views.indexOf(view), viewId = cameraViewId(view);
    if (operation === 'apply') {
        const patch = viewCamera({ ...view, position: view.position ?? camera.position, target: view.target ?? view.lookAt ?? camera.lookAt }, camera);
        return { success: true, changed: write(views, viewId, patch), persisted: false, data: view };
    }
    if (operation === 'update') {
        const patch = input.view && typeof input.view === 'object' ? asRecord(input.view) : Object.fromEntries(Object.entries(input).filter(([key]) => !['operation', 'action', 'viewId', 'id', 'view'].includes(key)));
        const updated: Config = { ...view, ...patch, id: view.id }, config = viewCamera({ ...updated, position: updated.position ?? camera.position, target: updated.target ?? updated.lookAt ?? camera.lookAt }, camera), nextCamera = asRecord(config.camera);
        views[index] = { ...updated, cameraType: nextCamera.type, position: vectorObject(nextCamera.position), target: vectorObject(nextCamera.lookAt), ...(nextCamera.type === 'perspective' ? { fov: nextCamera.fov } : { zoom: nextCamera.zoom }) };
        return { success: true, changed: write(views, currentViewId), persisted: false, data: views[index] };
    }
    if (operation === 'remove') {
        views.splice(index, 1);
        return { success: true, changed: write(views, currentViewId === viewId ? views.length ? cameraViewId(views[0]) : null : currentViewId), persisted: false, data: view };
    }
    throw new Error('未知视角操作，支持 list/save/apply/update/remove');
}
