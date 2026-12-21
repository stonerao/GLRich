import * as THREE from 'three';
import { WalkCollisionWorld } from './World.js';
import { WalkPhysics } from './Physics.js';
import { restoreCameraSnapshot } from '../../shared/CameraSnapshot.js';
import { configureWalk } from '../../../catalog/defaults/FirstPersonControls.js';

const nativeLockRequests = new WeakMap();

export class PreparedWalk {
    constructor(owner) {
        this.owner = owner; this.scene = owner.scene; this.config = configureWalk(owner.config.walk);
        this.canvas = this.scene.renderer.instance.domElement; this.document = this.canvas.ownerDocument;
        this.state = { phase: 'idle', error: '', debug: false, targetRef: '' };
        this.keys = new Set(); this.accumulator = 0; this.generation = 0;
        this.forward = new THREE.Vector3(); this.right = new THREE.Vector3(); this.direction = new THREE.Vector3();
        this.up = new THREE.Vector3(0, 1, 0); this.raycaster = new THREE.Raycaster(); this.ndc = new THREE.Vector2();
        this.abort = new AbortController();
        this.down = event => {
            if (this.state.phase !== 'selecting' || event.button !== 0 || event.target !== this.canvas) return;
            this.clickStart = [event.clientX, event.clientY]; event.stopImmediatePropagation();
        };
        this.pick = event => {
            if (this.state.phase !== 'selecting' || event.button !== 0 || event.target !== this.canvas) return;
            event.stopImmediatePropagation();
            const start = this.clickStart; this.clickStart = null;
            if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
            const rect = this.canvas.getBoundingClientRect();
            this.ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
            this.raycaster.setFromCamera(this.ndc, this.owner.camera);
            try { this.place(this.raycaster.ray); this.resume().catch(error => this.publish({ error: error.message })); }
            catch (error) { this.publish({ error: error.message }); }
        };
        this.keyDown = event => {
            if (this.state.phase !== 'walking' || event.code === 'Escape' || !this.scene.eventSystem?.isKeyboardFocused(event)) return;
            if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space'].includes(event.code)) {
                event.preventDefault(); this.keys.add(event.code);
            }
        };
        this.keyUp = event => this.keys.delete(event.code);
        this.mouseMove = event => {
            if (this.state.phase !== 'walking' || this.document.pointerLockElement !== this.canvas) return;
            const euler = this.owner.euler;
            euler.y -= (event.movementX || 0) * this.config.lookSpeed;
            euler.x = THREE.MathUtils.clamp(euler.x - (event.movementY || 0) * this.config.lookSpeed, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
            this.owner.camera.quaternion.setFromEuler(euler); this.owner.camera.updateMatrixWorld();
        };
        this.lockChange = () => {
            if (this.owner.modeManager.activeComponent !== this.owner && nativeLockRequests.get(this.canvas)?.owner !== this.owner) return;
            const locked = this.document.pointerLockElement === this.canvas;
            if (locked && !this.pendingLock && this.state.phase !== 'walking') {
                const abandoned = nativeLockRequests.get(this.canvas);
                if (abandoned?.owner === this.owner) this.releaseNativeLock(abandoned);
                this.document.exitPointerLock?.(); return;
            }
            this.owner.isPointerLocked = locked;
            if (locked && this.state.phase === 'paused' && this.pendingLock) {
                this.publish({ phase: 'walking', error: '' }); this.settleLock();
            } else if (!locked && this.state.phase === 'walking') this.pause(false);
            else if (!locked && this.pendingLock) this.settleLock(new Error('鼠标锁定已取消'));
            this.owner.emit('pointerlock', locked);
        };
        this.lockError = () => { if (!this.pendingLock) return; this.pendingLock.nativeComplete = true; const error = new Error('未能获取鼠标控制，请点击继续漫游重试'); this.publish({ error: error.message }); this.settleLock(error); };
        this.blur = () => { if (this.active) this.pause(); };
        this.visibility = () => { if (this.document.hidden) this.blur(); };
        this.canvas.addEventListener('pointerdown', this.down, true);
        this.document.defaultView.addEventListener('pointerup', this.pick, true);
        for (const [type, handler] of this.events()) this.document.addEventListener(type, handler);
        this.document.defaultView.addEventListener('blur', this.blur);
    }

    events() { return [['keydown', this.keyDown], ['keyup', this.keyUp], ['mousemove', this.mouseMove], ['pointerlockchange', this.lockChange], ['pointerlockerror', this.lockError], ['visibilitychange', this.visibility]]; }
    get active() { return ['selecting', 'paused', 'walking'].includes(this.state.phase); }
    publish(patch) { Object.assign(this.state, patch); this.owner.emit('walkStateChanged', this.getState()); this.invalidate(); }
    invalidate() { this.scene.getRuntimeService?.('render')?.invalidate('first-person-walk'); }
    getState() { return { ...this.state, generation: this.generation, active: this.active, ready: !!this.world?.bvh, requiresGroundSelection: this.state.phase === 'selecting', pointerLocked: this.document.pointerLockElement === this.canvas,
        position: this.physics && ['paused', 'walking'].includes(this.state.phase) ? this.physics.position.toArray() : null }; }

    /** @param {string} ref @param {{signal?:AbortSignal}} options */
    async prepare(ref = '', { signal } = {}) {
        if (this.disposed) throw new Error('漫游组件已销毁');
        if (this.active) this.exit();
        this.prepareAbort?.abort(); this.prepareAbort = new AbortController();
        const activeSignal = globalThis.AbortSignal.any([this.abort.signal, this.prepareAbort.signal, ...(signal ? [signal] : [])]);
        const generation = ++this.generation;
        this.publish({ phase: 'loading', error: '', targetRef: ref });
        try {
            if (ref) this.resolveRef(ref);
            if (!this.world?.bvh) {
                this.world?.dispose(); this.world = new WalkCollisionWorld(this.scene, this.config);
                await this.world.load(activeSignal); activeSignal.throwIfAborted();
                this.owner.componentScene.add(this.world.mesh); this.physics = new WalkPhysics(this.world, this.config);
            }
            activeSignal.throwIfAborted();
            if (generation !== this.generation || this.disposed) throw new Error('漫游准备已失效');
            if (!this.owner.modeManager.requestActivate(this.owner)) throw new Error('未取得漫游控制权');
            this.saved = this.owner.modeManager.adapters.get(this.owner).snapshot;
            const controls = this.scene.controls?.instance;
            if (controls) { controls.dispatchEvent?.({ type: 'start' }); controls.enableDamping = false; controls.autoRotate = false; }
            this.owner.isActive = true; this.clearInput(); this.publish({ phase: 'selecting' });
            return this.getState();
        } catch (error) {
            if (generation === this.generation && !this.disposed) { this.world?.dispose(); this.world = null; this.physics = null; this.publish({ phase: 'idle', error: error.message }); }
            throw error;
        }
    }

    resolveRef(ref) {
        const business = this.scene.getRuntimeService?.('industrial')?.config.objects.filter(object => object.ref === ref) || [];
        if (business.length === 1) return business[0];
        const matches = [];
        this.scene.scene.traverse(object => { if ([object.name, object.uuid, object.userData?.entityId, object.config?.id].includes(ref)) matches.push(object); });
        if (matches.length !== 1) throw new Error(matches.length ? '漫游目标引用不唯一，请选择地面' : '漫游目标不存在');
        return matches[0];
    }

    /** @param {{origin:number[],direction:number[]}} ray @param {{signal?:AbortSignal}} options */
    async prepareGround(ray, options = {}) {
        await this.prepare('', options);
        const origin = new THREE.Vector3().fromArray(ray.origin), direction = new THREE.Vector3().fromArray(ray.direction);
        if (!origin.toArray().every(Number.isFinite) || !direction.toArray().every(Number.isFinite) || !direction.lengthSq()) throw new Error('地面拾取射线无效');
        this.place(new THREE.Ray(origin, direction.normalize())); return this.getState();
    }

    place(ray) {
        if (this.state.phase !== 'selecting' || !this.world?.bvh) throw new Error('请先准备地面选择');
        const hit = this.world.bvh.raycastFirst(ray, THREE.DoubleSide);
        if (!hit || !this.world.validSlope(hit) || !this.world.contains(hit.point)) throw new Error('请选择厂区内平坦的道路或地面');
        const point = hit.point.clone(); point.y += 0.002;
        if (!this.physics.spawn(point)) throw new Error('这里空间不足，请避开设备、墙边和低矮顶棚');
        const camera = this.owner.camera;
        camera.getWorldDirection(this.forward); this.forward.y = 0;
        if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, -1);
        this.forward.normalize(); camera.position.copy(this.physics.position).y += this.physics.eyeHeight;
        camera.lookAt(this.right.copy(camera.position).add(this.forward)); camera.near = this.config.near; camera.fov = this.config.fov;
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(); this.owner.euler.setFromQuaternion(camera.quaternion);
        this.publish({ phase: 'paused', error: '' }); return this.getState();
    }

    resume() {
        if (this.state.phase !== 'paused') return Promise.reject(new Error(this.state.phase === 'selecting' ? '请先点击厂区地面选择安全起点' : '当前漫游尚未准备'));
        if (this.pendingLock) return this.pendingLock.promise;
        if (nativeLockRequests.has(this.canvas)) return Promise.reject(new Error('上次鼠标锁定请求尚未结束，请稍后重试'));
        this.clearInput();
        const pending = { owner: this.owner }; pending.promise = new Promise((resolve, reject) => { pending.resolve = resolve; pending.reject = reject; });
        pending.timer = window.setTimeout(() => { const error = new Error('等待鼠标锁定超时，请点击继续漫游重试'); this.publish({ error: error.message }); this.settleLock(error); }, this.config.pointerLockTimeoutMs);
        this.pendingLock = pending;
        nativeLockRequests.set(this.canvas, pending);
        try {
            if (!this.canvas.requestPointerLock) throw new Error('当前浏览器不支持鼠标锁定');
            const result = this.canvas.requestPointerLock();
            result?.then(() => {
                pending.nativeComplete = true;
                if (pending.cancelled) { if (this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.(); this.releaseNativeLock(pending); }
            }, error => {
                pending.nativeComplete = true;
                if (this.pendingLock === pending) { this.publish({ error: error.message }); this.settleLock(error); }
                this.releaseNativeLock(pending);
            });
        } catch (error) { pending.nativeComplete = true; this.publish({ error: error.message }); this.settleLock(error); }
        return pending.promise;
    }

    settleLock(error) {
        const pending = this.pendingLock;
        if (!pending) return;
        this.pendingLock = null; clearTimeout(pending.timer);
        if (error) {
            pending.cancelled = true;
            if (!pending.nativeComplete && this.document.pointerLockElement !== this.canvas) {
                pending.drain = () => { if (this.document.pointerLockElement !== this.canvas) return; this.document.exitPointerLock?.(); this.releaseNativeLock(pending); };
                this.document.addEventListener('pointerlockchange', pending.drain);
                pending.drainTimer = window.setTimeout(() => this.releaseNativeLock(pending), this.config.pointerLockTimeoutMs);
            } else this.releaseNativeLock(pending);
            pending.reject(error);
        } else { this.releaseNativeLock(pending); pending.resolve(this.getState()); }
    }

    releaseNativeLock(pending) {
        if (nativeLockRequests.get(this.canvas) === pending) nativeLockRequests.delete(this.canvas);
        if (pending.drain) this.document.removeEventListener('pointerlockchange', pending.drain);
        window.clearTimeout(pending.drainTimer);
    }

    clearInput() { this.keys.clear(); this.accumulator = 0; }
    pause(unlock = true) {
        this.clearInput(); this.settleLock(new Error('漫游已暂停'));
        if (this.state.phase === 'walking') this.publish({ phase: 'paused' });
        if (unlock && this.owner.modeManager.activeComponent === this.owner && this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.();
        return this.getState();
    }
    escape(reason) {
        if (reason === 'escape' && ['walking', 'paused'].includes(this.state.phase)) { this.pause(); return { retainControl: true }; }
        this.exit(reason); return this.getState();
    }
    exit(reason = 'manual', fromManager = false) {
        const ownsPointer = this.owner.modeManager.activeComponent === this.owner || nativeLockRequests.get(this.canvas)?.owner === this.owner;
        this.generation++; this.prepareAbort?.abort(); this.clearInput(); this.settleLock(new Error('漫游已退出'));
        if (this.state.phase === 'loading') { this.world?.dispose(); this.world = null; this.physics = null; }
        this.publish({ phase: 'idle', error: '', debug: false, targetRef: '' });
        if (ownsPointer && this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.();
        this.owner.isPointerLocked = false; this.owner.isActive = false;
        if (this.world) this.world.mesh.visible = false;
        restoreCameraSnapshot(this.scene, this.saved); this.saved = null;
        if (!fromManager) this.owner.modeManager.requestDeactivate(this.owner, reason);
        return true;
    }
    setDebug(visible) { if (!this.world?.bvh) throw new Error('碰撞场景尚未准备'); this.world.mesh.visible = !!visible; this.publish({ debug: !!visible }); return this.getState(); }

    update(delta) {
        if (this.state.phase !== 'walking' || this.document.pointerLockElement !== this.canvas) return;
        this.accumulator = Math.min(this.accumulator + delta, this.config.maxFrameDelta);
        const forward = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'));
        const side = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
        const camera = this.owner.camera; camera.getWorldDirection(this.forward); this.forward.y = 0; this.forward.normalize();
        this.right.crossVectors(this.forward, this.up); this.direction.copy(this.forward).multiplyScalar(forward).addScaledVector(this.right, side).normalize();
        const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? this.config.runSpeed : this.config.moveSpeed;
        this.physics.queries = 0; this.physics.queryMs = 0;
        while (this.accumulator >= this.config.fixedStep) { this.physics.step(this.direction, speed, this.config.fixedStep); this.accumulator -= this.config.fixedStep; }
        camera.position.copy(this.physics.position).y += this.physics.eyeHeight; camera.updateMatrixWorld();
        const controls = this.scene.controls?.instance;
        controls?.target.copy(camera.position).addScaledVector(this.forward, 10); controls?.dispatchEvent?.({ type: 'change' });
    }

    dispose() {
        if (this.disposed) return;
        this.exit('dispose'); this.disposed = true; this.abort.abort(); this.world?.dispose(); this.world = null;
        this.canvas.removeEventListener('pointerdown', this.down, true); this.document.defaultView.removeEventListener('pointerup', this.pick, true);
        for (const [type, handler] of this.events()) this.document.removeEventListener(type, handler);
        this.document.defaultView.removeEventListener('blur', this.blur);
    }
}
