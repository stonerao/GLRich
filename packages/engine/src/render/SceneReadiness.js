const messageOf = error => error?.message || error?.error?.message || String(error?.error || error || '加载失败');
const cancelled = () => Object.assign(new Error('场景加载已取消'), { name: 'AbortError' });

/** 同一场景的资源、引用、GPU 与首帧门禁；由原有 Scene 循环驱动。 */
export class SceneReadiness {
    constructor(scene) {
        this.scene = scene;
        this.generation = 0;
        this.records = new Map();
        this.listeners = new Set();
        this.waiters = new Set();
        this.holds = new Set();
        this.probe = () => ({ resources: true, bindings: true });
        this.business = { state: 'disabled', mode: null, canWriteBusiness: false };
        this.compiled = false;
        this.firstFrame = false;
        this.disposed = false;
        this.compiling = null;
        this.failure = null;
        this.lastSignature = '';
        this.lastPublished = '';
        this.publishedComponents = '';
    }

    setProbe(probe) { this.probe = probe; this.invalidate(); }

    /** 读取当前场景的统一等待预算；Loading 开关只控制展示，不跳过就绪门禁。 */
    getWaitBudget() {
        const value = this.scene.options?.loading?.readinessTimeoutMs;
        return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : 300000;
    }

    /** 新工程恢复会取消上一工程的等待，组件内资源重试只更新 generation。 */
    begin() {
        this.rejectWaiters(cancelled());
        this.restoreError = null;
        const token = {};
        this.holds.add(token);
        this.invalidate();
        return () => { this.holds.delete(token); this.update(); };
    }

    invalidate() {
        if (this.disposed) return;
        this.scene.editorFrames?.wake();
        this.cancelCompilation();
        this.generation++;
        this.compiled = false;
        this.firstFrame = false;
        this.failure = null;
    }

    track(ref, type, component) {
        this.remove(ref);
        const record = { ref, type, component, mounted: false, error: null, off: [] };
        this.records.set(ref, record);
        const bind = (event, handler) => {
            component.on?.(event, handler);
            record.off.push(() => component.off?.(event, handler));
        };
        let bytes = 0, ratio = 0;
        bind('loadStart', () => { bytes = 0; ratio = 0; record.error = null; this.invalidate(); });
        bind('loadProgress', ({ transfer, progress } = {}) => {
            // 重复事件、渲染帧和空心跳不续时。未知总大小的流按实际字节推进。
            if (!(transfer?.loaded > bytes || progress > ratio)) return;
            if (transfer?.loaded > bytes) bytes = transfer.loaded;
            if (progress > ratio) ratio = progress;
            for (const waiter of this.waiters) waiter.renew?.();
        });
        for (const event of ['loadError', 'bakedLightingError', 'visualError']) {
            bind(event, error => { record.error = messageOf(error); this.invalidate(); this.publish(); });
        }
        if (type === 'GaussianSplatLoader') bind('error', error => { record.error = messageOf(error); this.invalidate(); this.publish(); });
        // 材质替换也可能发生在组件 ready 之后，必须重新编译而非沿用旧首帧。
        for (const event of ['loadComplete', 'loaded', 'ready', 'bakedLightingApplied', 'bakedLightingRemoved', 'surfaceProfileApplied', 'visualReady', 'bound']) {
            bind(event, () => { record.error = null; this.invalidate(); });
        }
        this.invalidate();
    }

    mounted(ref, component) {
        const record = this.records.get(ref);
        if (record?.component !== component) return;
        record.mounted = true;
        this.invalidate();
    }

    fail(ref, component, error) {
        const record = this.records.get(ref);
        if (record?.component !== component) return;
        record.error = messageOf(error);
        this.invalidate();
        this.publish();
    }

    remove(ref, component = undefined) {
        const record = this.records.get(ref);
        if (!record || (component && record.component !== component)) return;
        record.off.forEach(off => off());
        this.records.delete(ref);
        this.invalidate();
    }

    setBusiness(state) {
        this.externalBusiness = true;
        this.business = { ...state };
        this.publish();
    }

    failRestore(error) { this.restoreError = messageOf(error); this.publish(); }

    components() {
        return [...this.records.values()].map(record => {
            let status = { resources: false, bindings: false };
            try {
                if (record.mounted && !record.component.isDisposed) status = this.probe(record.type, record.component);
            } catch (error) { status = { ...status, error: messageOf(error) }; }
            return { ref: record.ref, type: record.type, mounted: record.mounted, ...status, error: status.error || record.error };
        });
    }

    getSnapshot() {
        return this.buildSnapshot(this.components());
    }

    /** @param {ReturnType<SceneReadiness['components']>} components */
    buildSnapshot(components) {
        if (!this.externalBusiness) {
            const runtime = this.scene.getRuntimeService?.('industrial');
            this.business = { state: runtime ? runtime.getSessionSnapshot() ? 'ready' : 'pending' : 'disabled', mode: runtime?.mode || null, canWriteBusiness: false };
        }
        const instances = !this.holds.size && components.every(item => item.mounted);
        const resources = instances && components.every(item => item.resources);
        const bindings = resources && components.every(item => item.bindings);
        const error = this.restoreError || this.failure || components.find(item => item.error)?.error || null;
        const renderReady = !this.disposed && !error && bindings && this.compiled && this.firstFrame;
        const phase = !instances ? 'instances' : !resources ? 'resources' : !bindings ? 'bindings' : !this.compiled ? 'compile' : !this.firstFrame ? 'frame' : 'ready';
        return {
            schemaVersion: 1, generation: this.generation,
            state: this.disposed ? 'cancelled' : error ? 'error' : renderReady ? 'ready' : 'pending',
            phase, renderReady, businessReady: this.business.state === 'ready',
            stages: { instances, resources, bindings, compile: this.compiled, frame: this.firstFrame },
            components, error, business: { ...this.business }
        };
    }

    update() {
        if (this.disposed) return;
        const snapshot = this.getSnapshot();
        const signature = JSON.stringify([snapshot.stages.instances, snapshot.components]);
        if (signature !== this.lastSignature) { this.lastSignature = signature; this.invalidate(); }
        const generation = this.generation;
        if (snapshot.stages.bindings && !snapshot.error && !this.compiled && !this.compiling) this.compile();
        this.pollCompilation();
        // 编译期间替换材质可能使本轮探测失效，正常帧只复用这一轮的组件状态。
        if (generation !== this.generation) { this.publish(); return; }
        const changed = snapshot.generation !== generation || snapshot.stages.compile !== this.compiled || this.failure;
        this.publish(changed ? this.buildSnapshot(snapshot.components) : snapshot, signature);
    }

    compile() {
        const renderer = this.scene.renderer?.instance;
        const camera = this.scene.camera?.instance;
        if (!renderer || !camera) return;
        const generation = this.generation;
        const previous = renderer.debug?.onShaderError;
        const shaderError = (gl, program, vertex, fragment) => {
            if (generation === this.generation) this.failure = `Shader 编译失败：${gl.getProgramInfoLog(program) || gl.getShaderInfoLog(fragment) || gl.getShaderInfoLog(vertex) || '未知错误'}`;
            previous?.(gl, program, vertex, fragment);
        };
        if (renderer.debug) renderer.debug.onShaderError = shaderError;
        const batch = { generation, renderer, camera, scene: this.scene.scene, work: null };
        this.compiling = batch;
        try {
            const work = new SceneCompilation(renderer, batch.scene, camera, () => this.invalidate());
            if (this.compiling !== batch || generation !== this.generation || this.disposed) { work.dispose(); return; }
            batch.work = work;
        } catch (error) {
            if (generation === this.generation && !this.disposed) this.failure = messageOf(error);
            this.cancelCompilation();
        } finally {
            if (renderer.debug?.onShaderError === shaderError) renderer.debug.onShaderError = previous;
        }
    }

    pollCompilation() {
        const batch = this.compiling;
        if (!batch) return;
        if (batch.generation !== this.generation || this.disposed) { this.cancelCompilation(); return; }
        if (batch.scene !== this.scene.scene || batch.renderer !== this.scene.renderer?.instance || batch.camera !== this.scene.camera?.instance) { this.invalidate(); return; }
        try {
            const state = batch.work.poll();
            if (state === 'changed') { this.invalidate(); return; }
            if (state === 'ready' || this.failure) {
                this.compiled = state === 'ready' && !this.failure;
                this.cancelCompilation();
            }
        } catch (error) {
            this.failure = messageOf(error);
            this.cancelCompilation();
        }
    }

    cancelCompilation() {
        const batch = this.compiling;
        if (!batch) return;
        this.compiling = null;
        batch.work?.dispose();
    }

    /** 只由主 Renderer 调用，离屏反射/摄像头捕获不计作可运行首帧。 */
    beforeFrame() {
        this.update();
        const renderer = this.scene.renderer?.instance;
        const generation = this.generation;
        const previous = renderer?.debug?.onShaderError;
        let shaderFailure = null;
        const handler = (gl, program, vertex, fragment) => {
            shaderFailure = `Shader 编译失败：${gl.getProgramInfoLog(program) || gl.getShaderInfoLog(fragment) || gl.getShaderInfoLog(vertex) || '未知错误'}`;
            previous?.(gl, program, vertex, fragment);
        };
        if (renderer?.debug) renderer.debug.onShaderError = handler;
        return error => {
            if (renderer?.debug?.onShaderError === handler) renderer.debug.onShaderError = previous;
            if (this.disposed || generation !== this.generation) return;
            if (error || shaderFailure) {
                this.failure = shaderFailure || messageOf(error);
                this.publish();
            } else if (this.compiled && !this.failure && !this.firstFrame) {
                this.firstFrame = true;
                this.publish();
            }
        };
    }

    subscribe(listener) {
        this.listeners.add(listener);
        listener(this.getSnapshot());
        return () => this.listeners.delete(listener);
    }

    /** @param {{signal?: AbortSignal, timeoutMs?: number, stage?: 'resources'|'bindings'|'render', deferErrorsWhileUpdating?: boolean}} [options] */
    wait(options = {}) {
        const { signal, timeoutMs = this.getWaitBudget(), stage = 'render', deferErrorsWhileUpdating = false } = options;
        if (signal?.aborted || this.disposed) return Promise.reject(cancelled());
        if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) return Promise.reject(new RangeError('场景等待预算必须为正整数毫秒'));
        return new Promise((resolve, reject) => {
            const done = (error, snapshot = undefined) => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', abort);
                this.waiters.delete(waiter);
                if (error) reject(error); else resolve(snapshot);
            };
            const abort = () => done(cancelled());
            const expire = () => {
                const snapshot = this.getSnapshot();
                const pendingComponents = snapshot.components.filter(item => !item.resources || !item.bindings)
                    .map(({ ref, type, message }) => ({ ref, type, message }));
                const blocked = pendingComponents.find(item => item.message);
                const hint = blocked ? `，${blocked.ref}（${blocked.message}）` : '';
                done(Object.assign(new Error(`场景 ${snapshot.phase} 阶段等待超时${hint}，可重试或延长场景等待预算`), {
                    code: 'SCENE_READINESS_TIMEOUT', timeoutMs, stage, phase: snapshot.phase, generation: snapshot.generation, pendingComponents
                }));
            };
            let timer = setTimeout(expire, timeoutMs);
            // 调用方显式要求的等待上限仍为硬截止，场景的默认等待按最后一次进度计算。
            const renew = options.timeoutMs === undefined ? () => {
                clearTimeout(timer);
                timer = setTimeout(expire, timeoutMs);
            } : undefined;
            const waiter = { stage, done, deferErrorsWhileUpdating, renew };
            this.waiters.add(waiter);
            signal?.addEventListener('abort', abort, { once: true });
            this.update();
        });
    }

    publish(snapshot = this.getSnapshot(), componentSignature = JSON.stringify([snapshot.stages.instances, snapshot.components])) {
        const signature = JSON.stringify({ ...snapshot, components: undefined });
        if (signature !== this.lastPublished || componentSignature !== this.publishedComponents) {
            this.lastPublished = signature;
            this.publishedComponents = componentSignature;
            this.listeners.forEach(listener => listener(snapshot));
        }
        for (const waiter of this.waiters) {
            // 配置重试的同步批次可能尚未清除上一次资源错误，批次完成后再判定。
            if (snapshot.error) { if (!waiter.deferErrorsWhileUpdating || !this.holds.size) waiter.done(new Error(snapshot.error)); }
            else if (waiter.stage === 'render' ? snapshot.renderReady : snapshot.stages[waiter.stage]) waiter.done(null, snapshot);
        }
    }

    rejectWaiters(error) { for (const waiter of this.waiters) waiter.done(error); }

    dispose() {
        this.disposed = true;
        this.generation++;
        this.cancelCompilation();
        this.rejectWaiters(cancelled());
        for (const record of this.records.values()) record.off.forEach(off => off());
        this.records.clear();
        this.holds.clear();
        this.listeners.clear();
    }
}
import { SceneCompilation } from './SceneCompilation.js';

