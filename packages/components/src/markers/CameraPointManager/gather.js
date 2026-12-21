import * as THREE from 'three';

export const CAMERA_GATHER_ID_KEY = '__w3dCameraGatherId';

function markerTexture(name, count) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 80;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建摄像头分组标记');
    context.fillStyle = '#083b58';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#48c9ec';
    context.lineWidth = 4;
    context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    context.fillStyle = '#ffffff';
    context.font = 'bold 28px sans-serif';
    context.textBaseline = 'middle';
    context.fillText(`${name} (${count})`, 14, 40, 292);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export class CameraPointGather {
    constructor(manager, groups) {
        this.manager = manager;
        this.groups = [];
        this.visibility = new Map();
        this.released = false;
        try {
            for (const group of groups) {
                const texture = markerTexture(group.name, group.pointIds.length);
                const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, sizeAttenuation: !manager.config.industrial?.enabled }));
                marker.position.fromArray(group.position);
                marker.userData[CAMERA_GATHER_ID_KEY] = group.id;
                if (manager.config.industrial?.enabled) marker.layers.set(manager.config.industrial.layer);
                const size = manager.config.imageSize || 1;
                marker.scale.set(size * 4, size, 1);
                manager.componentScene.add(marker);
                manager._interactiveObjects.push(marker);
                this.groups.push({ ...group, marker, expanded: false });
            }
            this.sync();
            manager.scene?.eventSystem?.invalidateInteractiveCache?.();
        } catch (error) {
            this.release();
            throw error;
        }
    }

    sync() {
        if (this.released) return;
        const manager = this.manager, editing = Boolean(manager._editing?.owner);
        for (const group of this.groups) {
            group.marker.visible = !editing && !group.expanded;
            for (const id of group.pointIds) {
                const record = manager._pointMap.get(id);
                if (!record?.group) continue;
                const object = record.group;
                let state = this.visibility.get(object);
                if (!state) { state = { id, baseline: object.visible, applied: object.visible }; this.visibility.set(object, state); }
                else if (object.visible !== state.applied) state.baseline = object.visible;
                state.applied = state.baseline && record.point.visible !== false && (editing || group.expanded);
                object.visible = state.applied;
            }
        }
        if (manager.config.industrial?.enabled) {
            const camera = manager.scene?.camera?.instance, canvas = manager.scene?.renderer?.instance?.domElement;
            if (camera && canvas) {
                const height = 2 * manager.config.industrial.iconPixels / (Math.max(canvas.clientHeight, 1) * camera.projectionMatrix.elements[5]);
                for (const group of this.groups) group.marker.scale.set(height * 4, height, 1);
            }
        }
    }

    forget(object) { this.visibility.delete(object); }

    expand(id) {
        if (this.released || this.manager._editing?.owner) return false;
        const group = this.groups.find(item => item.id === id);
        if (!group) return false;
        group.expanded = true;
        this.sync();
        this.manager.scene?.renderOnce?.();
        return true;
    }

    reveal(pointId) {
        const group = this.groups.find(item => item.pointIds.includes(pointId));
        return group ? this.expand(group.id) : false;
    }

    reset() {
        if (this.released || this.manager._editing?.owner) return false;
        for (const group of this.groups) group.expanded = false;
        this.sync();
        this.manager.scene?.renderOnce?.();
        return true;
    }

    release() {
        if (this.released) return;
        this.released = true;
        for (const [object, state] of this.visibility) {
            if (object.visible === state.applied) object.visible = state.baseline && this.manager._pointMap.get(state.id)?.point.visible !== false;
        }
        this.visibility.clear();
        const markers = new Set(this.groups.map(group => group.marker));
        for (const marker of markers) { marker.removeFromParent(); marker.material.map?.dispose(); marker.material.dispose(); }
        this.manager._interactiveObjects = this.manager._interactiveObjects.filter(object => !markers.has(object));
        this.manager.scene?.eventSystem?.invalidateInteractiveCache?.();
        this.manager.scene?.renderOnce?.();
        if (this.manager._cameraGather === this) this.manager._cameraGather = null;
    }
}
