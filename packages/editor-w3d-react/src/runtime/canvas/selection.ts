import { Box3, Box3Helper, type Object3D } from 'three';
import type { Scene } from '@w3d/engine';

export function createCanvasSelection(scene: Scene, resolve: () => Object3D | null) {
    const bounds = new Box3();
    let helper: Box3Helper | null = null, target: Object3D | null = null, matrix = '', disposed = false;
    const clear = () => { helper?.removeFromParent(); helper?.dispose(); helper = null; target = null; matrix = ''; };
    const refresh = (force = false) => {
        if (disposed) return;
        const next = resolve();
        if (!next) { if (helper) { clear(); scene.getRuntimeService('render').invalidate('canvas-selection-clear'); } return; }
        next.updateWorldMatrix(true, false);
        const signature = next.matrixWorld.elements.join(',');
        if (!force && target === next && matrix === signature) return;
        target = next; matrix = signature;
        bounds.setFromObject(next);
        if (!helper) {
            helper = new Box3Helper(bounds, 0xffff00);
            helper.name = '__w3dEditorSelectionBoxHelper'; helper.userData.__editorIgnoreRaycast = true;
            scene.scene.add(helper);
        }
        helper.visible = !bounds.isEmpty();
        scene.getRuntimeService('render').invalidate('canvas-selection');
    };
    const service = { update() { refresh(); }, dispose: clear };
    scene.setRuntimeService('react-canvas-selection', service);
    return { refresh: () => refresh(true), dispose() { disposed = true; scene.removeRuntimeService('react-canvas-selection', service); } };
}
