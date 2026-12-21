import { captureCameraSnapshot, restoreCameraSnapshot } from './CameraSnapshot.js';

const SCENE_MANAGER_KEY = '__w3dCameraModeManager__';

/**
 * 场景级相机模式仲裁器。
 * 统一管理 Orbit / Fly / FirstPerson / Tour 的互斥关系。
 */
export class CameraModeManager {
    constructor(scene) {
        this.scene = scene;
        this.activeComponent = null;
        this.activeMode = 'orbit';
        this.adapters = new Map();
        this.activationVersion = 0;
        this.handleEscape = () => this.requestExit('escape');
        this.handlePointerLockLost = () => {
            if (this.adapters.get(this.activeComponent)?.exitOnPointerLockLoss) this.requestExit('pointer-lock-lost');
        };
    }

    register(component, adapter = {}) {
        if (!component) return;
        this.bindInput();
        const mode = String(adapter.mode || 'custom');
        const lockKey = adapter.lockKey || this.createLockKey(mode, component);
        this.adapters.set(component, {
            mode,
            deactivate: adapter.deactivate,
            escape: adapter.escape,
            restoreOnEscape: adapter.restoreOnEscape === true,
            exitOnPointerLockLoss: adapter.exitOnPointerLockLoss === true,
            lockKey,
            orbitEnabled: adapter.orbitEnabled
        });
    }

    unregister(component) {
        if (!component) return;
        const adapter = this.adapters.get(component);
        if (this.activeComponent === component) {
            const saved = adapter?.snapshot, version = this.activationVersion;
            try { adapter?.deactivate?.('unregister'); }
            catch (error) { this.scene.eventSystem?.emit('inputError', { error, reason: 'unregister' }); }
            finally {
                if (version === this.activationVersion) restoreCameraSnapshot(this.scene, saved);
                this.requestDeactivate(component, 'unregister');
                this.syncOrbitState();
            }
        }
        this.adapters.delete(component);
        if (!this.adapters.size) this.unbindInput();
    }

    requestActivate(component) {
        const next = this.adapters.get(component);
        if (!next) return false;

        if (this.activeComponent === component) {
            this.acquireOrbitLock(next);
            this.syncOrbitState();
            return true;
        }

        const prevComponent = this.activeComponent;
        const prev = prevComponent ? this.adapters.get(prevComponent) : null;
        if (prevComponent && prev) {
            try {
                prev.deactivate?.('camera-mode-switch');
            } catch (error) {
                // eslint-disable-next-line no-console
                console.warn('[CameraModeManager] failed to deactivate previous mode', error);
            }
            this.releaseOrbitLock(prev);
        }

        this.activeComponent = component;
        this.activeMode = next.mode;
        this.activationVersion++;
        if (next.restoreOnEscape) next.snapshot = captureCameraSnapshot(this.scene);
        this.acquireOrbitLock(next);
        this.syncOrbitState();
        this.scene.eventSystem?.focusKeyboard?.();
        return true;
    }

    requestDeactivate(component, reason = 'manual') {
        if (!component || this.activeComponent !== component) return false;
        void reason;

        const current = this.adapters.get(component);
        if (current) current.snapshot = null;
        this.releaseOrbitLock(current);
        this.activeComponent = null;
        this.activeMode = 'orbit';
        this.syncOrbitState();
        return true;
    }

    /** 同步返回是否接管 Escape；异步业务退出成功后才释放当前 owner，失败保留现场。 */
    requestExit(reason = 'escape') {
        const component = this.activeComponent, adapter = this.adapters.get(component);
        if (!component || !adapter) return false;
        if (this.pendingExit?.component === component && this.pendingExit.version === this.activationVersion) return true;
        const token = { component, version: this.activationVersion, saved: adapter.snapshot };
        this.pendingExit = token;
        const complete = (result) => {
            if (this.activationVersion !== token.version || this.adapters.get(component) !== adapter) return;
            if (reason === 'escape' && result?.retainControl === true) { this.syncOrbitState(); return; }
            restoreCameraSnapshot(this.scene, token.saved);
            this.requestDeactivate(component, reason);
            this.syncOrbitState();
        };
        const failed = error => {
            if (this.activationVersion !== token.version || this.adapters.get(component) !== adapter) return;
            component.reportError?.(error);
            component.emit?.('controlError', { message: error?.message || String(error), reason });
            this.scene.eventSystem?.emit('inputError', { error, reason });
        };
        const clear = () => { if (this.pendingExit === token) this.pendingExit = null; };
        try {
            const result = (adapter.escape || adapter.deactivate)?.(reason);
            if (result?.then) token.promise = Promise.resolve(result).then(complete, failed).finally(clear);
            else { complete(result); clear(); }
        } catch (error) { failed(error); clear(); }
        return true;
    }

    bindInput() {
        const input = this.scene.eventSystem;
        if (this.input === input) return;
        this.unbindInput(); this.input = input;
        input?.on('escape', this.handleEscape);
        input?.on('pointerlocklost', this.handlePointerLockLost);
    }

    unbindInput() {
        this.input?.off('escape', this.handleEscape);
        this.input?.off('pointerlocklost', this.handlePointerLockLost);
        this.input = null;
    }

    getState() {
        return {
            activeMode: this.activeMode,
            hasActiveCameraComponent: !!this.activeComponent
        };
    }

    createLockKey(mode, component) {
        const name = component?.name || component?.config?.name || component?.uuid || 'camera';
        return `camera-mode:${mode}:${String(name)}`;
    }

    getSceneControls() {
        return this.scene?.controls || null;
    }

    acquireOrbitLock(adapter) {
        if (!adapter) return;
        if (this.allowsOrbit(adapter)) {
            this.releaseOrbitLock(adapter);
            return;
        }
        const controls = this.getSceneControls();
        if (!controls?.instance) return;

        if (typeof controls.acquireLock === 'function') {
            controls.acquireLock(adapter.lockKey);
            return;
        }

        controls.instance.enabled = false;
    }

    releaseOrbitLock(adapter) {
        if (!adapter) return;
        const controls = this.getSceneControls();
        if (!controls?.instance) return;

        if (typeof controls.releaseLock === 'function') {
            controls.releaseLock(adapter.lockKey);
            return;
        }

        controls.instance.enabled = true;
    }

    syncOrbitState() {
        const controls = this.getSceneControls();
        if (!controls?.instance) return;

        if (typeof controls.applyEnabledState === 'function') {
            controls.applyEnabledState();
            return;
        }

        controls.instance.enabled = !this.activeComponent || this.allowsOrbit(this.adapters.get(this.activeComponent));
    }

    allowsOrbit(adapter) {
        return typeof adapter?.orbitEnabled === 'function' ? adapter.orbitEnabled() === true : adapter?.orbitEnabled === true;
    }
}

export function getCameraModeManager(scene) {
    if (!scene) return null;
    if (!scene[SCENE_MANAGER_KEY]) {
        scene[SCENE_MANAGER_KEY] = new CameraModeManager(scene);
    }
    return scene[SCENE_MANAGER_KEY];
}
