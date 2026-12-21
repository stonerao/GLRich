import * as THREE from 'three';
import { getCameraModeManager } from '../../controls/shared/CameraModeManager.js';

const orbitSettings = ['enabled', 'enableDamping', 'dampingFactor', 'autoRotate', 'autoRotateSpeed',
    'enablePan', 'enableRotate', 'enableZoom', 'screenSpacePanning', 'panSpeed', 'rotateSpeed', 'zoomSpeed',
    'minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle', 'minAzimuthAngle', 'maxAzimuthAngle'];

/** 源巡视相机的姿态算法；所有权交给平台相机仲裁器，不安装新循环或 DOM 监听。 */
export class PatrolCamera {
    constructor(patrol) {
        this.patrol = patrol;
        this.scene = patrol.scene;
        this.manager = getCameraModeManager(this.scene);
        this.owner = null;
        this.mode = 'none';
        this.entityId = '';
        this.saved = null;
        this.orientation = new THREE.Quaternion();
        this.manager?.register(this, {
            mode: 'inspection', lockKey: `inspection:${patrol.uuid}`,
            orbitEnabled: () => this.mode === 'external', deactivate: () => this.exit()
        });
    }

    enter(owner, mode, entityId) {
        if (!['external', 'monitor'].includes(mode) || !this.patrol.entries.get(entityId)?.root.visible) return false;
        const camera = this.scene.camera?.instance, controls = this.scene.controls?.instance;
        if (!camera || !controls) return false;
        this.mode = mode;
        if (!this.manager?.requestActivate(this)) return false;
        if (!this.saved) {
            this.saved = {
                position: camera.position.clone(), quaternion: camera.quaternion.clone(),
                target: controls.target.clone(), near: camera.near, far: camera.far, fov: camera.fov,
                exposure: this.scene.renderer?.instance?.toneMappingExposure,
                controls: Object.fromEntries(orbitSettings.map(key => [key, controls[key]]))
            };
            controls.dispatchEvent?.({ type: 'start' });
            controls.enableDamping = false;
            controls.autoRotate = false;
        }
        this.owner = owner;
        this.entityId = entityId;
        this.needsSnap = true;
        this.update();
        this.changed();
        return true;
    }

    update() {
        if (!this.saved) return;
        const item = this.patrol.entries.get(this.entityId)?.fact;
        if (!item || !this.patrol.visible() || !this.patrol.entries.get(this.entityId)?.root.visible) { this.exit(); return; }
        const changed = this.viewId !== item.id || this.previousMode !== this.mode;
        if (item.offline && !changed && !this.needsSnap) return;
        const camera = this.scene.camera.instance, controls = this.scene.controls.instance;
        const drone = item.type === 'drone';
        camera.fov = this.mode === 'monitor' ? 42 : 52;
        camera.near = 0.5;
        camera.updateProjectionMatrix();
        const position = new THREE.Vector3().fromArray(item.position);
        const forward = new THREE.Vector3(Math.sin(item.heading), 0, Math.cos(item.heading));
        const target = position.clone().add(new THREE.Vector3(0, 1, 0));
        if (this.mode === 'external') {
            if (changed || this.needsSnap) {
                Object.assign(controls, {
                    enableDamping: this.saved.controls.enableDamping, autoRotate: false,
                    enablePan: false, enableRotate: true, enableZoom: true, rotateSpeed: 0.6, zoomSpeed: 0.8,
                    minDistance: drone ? 5 : 2.5, maxDistance: drone ? 80 : 35,
                    minPolarAngle: 0.08, maxPolarAngle: Math.PI * 0.49
                });
                camera.position.copy(position).addScaledVector(forward, drone ? -18 : -8);
                camera.position.y += drone ? 9 : 4.5;
                controls.target.copy(target);
                camera.lookAt(target);
            } else {
                camera.position.add(target.clone().sub(controls.target));
                controls.target.copy(target);
            }
        } else {
            controls.enableDamping = false;
            camera.position.copy(position).addScaledVector(forward, drone ? -18 : -8);
            camera.position.y += drone ? 9 : 4.5;
            target.fromArray(item.inspectionTarget.position);
            if (drone && !item.inspectionTarget.entityId) target.y = 0.15;
            if (target.distanceTo(position) < 3) {
                target.copy(position).addScaledVector(forward, drone ? 5 : 2);
                target.y += 1;
            }
            camera.lookAt(target);
            const now = this.scene.getFrameTime();
            if (changed || this.needsSnap || Math.abs(item.lastSeen - this.lookTime) > 1) this.orientation.copy(camera.quaternion);
            else {
                this.orientation.slerp(camera.quaternion, 1 - Math.exp(-Math.max(0, now - this.timestamp) / 100));
                camera.quaternion.copy(this.orientation);
            }
            controls.target.copy(target);
        }
        this.manager.requestActivate(this);
        camera.updateMatrixWorld();
        this.viewId = item.id;
        this.previousMode = this.mode;
        this.lookTime = item.lastSeen;
        this.timestamp = this.scene.getFrameTime();
        this.needsSnap = false;
        this.scene.getRuntimeService?.('render')?.invalidate('inspection-camera');
    }

    release(owner) { return this.owner === owner ? this.exit() : false; }
    getState() { return { owner: this.owner, mode: this.mode, entityId: this.entityId }; }

    exit() {
        if (!this.saved) return false;
        const camera = this.scene.camera.instance, controls = this.scene.controls.instance;
        const saved = this.saved;
        this.saved = null;
        if (this.manager.activeComponent !== this) {
            this.owner = null; this.mode = 'none'; this.entityId = ''; this.viewId = null;
            this.changed(); return true;
        }
        camera.position.copy(saved.position);
        camera.quaternion.copy(saved.quaternion);
        camera.near = saved.near; camera.far = saved.far; camera.fov = saved.fov;
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        controls.target.copy(saved.target);
        Object.assign(controls, saved.controls);
        if (this.scene.renderer?.instance) this.scene.renderer.instance.toneMappingExposure = saved.exposure;
        this.owner = null; this.mode = 'none'; this.entityId = ''; this.viewId = null;
        this.manager?.requestDeactivate(this);
        this.changed();
        return true;
    }

    changed() {
        this.patrol.owner.emit('viewChange', this.getState());
        this.scene.getRuntimeService?.('render')?.invalidate('inspection-view');
    }

    dispose() { this.exit(); this.manager?.unregister(this); }
}
