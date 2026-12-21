import { HalfFloatType, Mesh, MeshBasicMaterial, NoToneMapping, OrthographicCamera, PlaneGeometry, Scene, Vector2, WebGLRenderTarget } from 'three';
import { withRendererState } from './RendererState.js';

/** @typedef {Pick<DOMRectReadOnly, 'left'|'top'|'right'|'bottom'|'width'|'height'>} FeedRect */
/** @typedef {{camera: import('three').Camera, subjectId?: string|null, sampleTime: number, revision?: string|number, paused?: boolean, offline?: boolean, hiddenObjects?: import('three').Object3D[], materialOverrides?: Array<{mesh: import('three').Mesh, material: import('three').Material|import('three').Material[]}>}} CameraFeedFrame */
/** @typedef {{viewRef: string, hasFrame: boolean, sampleTime?: number, subjectId?: string|null, diagnostic: string, connected: boolean, paused: boolean, offline: boolean}} CameraFeedState */
/** @typedef {{getRect: () => FeedRect|null, getClipRect?: () => FeedRect|null, onDiagnostic?: (message: string) => void, onState?: (state: CameraFeedState) => void}} CameraFeedViewOptions */

/** CSS 屏幕矩形转 renderer 逻辑像素；setViewport 内部负责 DPR。 */
export function cameraFeedRect(rect, canvas, size, clipRect = rect) {
    if (!rect || !canvas.width || !canvas.height || !rect.width || !rect.height) return null;
    const sx = size.x / canvas.width, sy = size.y / canvas.height;
    const viewport = [(rect.left - canvas.left) * sx, (canvas.bottom - rect.bottom) * sy, rect.width * sx, rect.height * sy];
    const clip = clipRect || rect;
    const x = Math.max(0, viewport[0], (clip.left - canvas.left) * sx);
    const y = Math.max(0, viewport[1], (canvas.bottom - clip.bottom) * sy);
    const width = Math.max(0, Math.min(size.x, viewport[0] + viewport[2], (clip.right - canvas.left) * sx) - x);
    const height = Math.max(0, Math.min(size.y, viewport[1] + viewport[3], (canvas.bottom - clip.top) * sy) - y);
    return { viewport, scissor: [x, y, width, height], visible: width > 0 && height > 0, clipped: width < viewport[2] || height < viewport[3] };
}

export class SceneCameraFeedService {
    constructor(scene) {
        this.scene = scene;
        this.sources = new Map();
        this.listeners = new Set();
        this.views = new Set();
        this.captureOverrides = new Map();
        this.size = new Vector2();
        this.disposed = false;
    }

    /** @param {string} viewRef @param {{label?: string, getFrame: () => CameraFeedFrame|null, onFrame?: (frame: {viewRef: string, subjectId?: string|null, sampleTime: number}) => void}} source */
    registerSource(viewRef, source) {
        if (this.disposed) throw new Error('摄像头画面服务已销毁');
        if (!viewRef || typeof source.getFrame !== 'function') throw new Error('摄像头画面源需要 viewRef 和 getFrame');
        if (this.sources.has(viewRef)) throw new Error(`摄像头画面引用重复: ${viewRef}`);
        this.sources.set(viewRef, source);
        this.invalidate(viewRef);
        this.notifySources();
        return () => { if (this.sources.get(viewRef) === source) { this.sources.delete(viewRef); this.notifySources(); } };
    }

    /** @returns {Array<{viewRef: string, label: string}>} */
    getSources() { return [...this.sources].map(([viewRef, source]) => ({ viewRef, label: source.label || viewRef })); }
    /** @param {(sources: Array<{viewRef: string, label: string}>) => void} listener */
    subscribe(listener) { this.listeners.add(listener); listener(this.getSources()); return () => this.listeners.delete(listener); }
    notifySources() { for (const listener of this.listeners) listener(this.getSources()); }

    registerCaptureOverride(owner, prepare) {
        this.captureOverrides.set(owner, prepare);
        return () => { if (this.captureOverrides.get(owner) === prepare) this.captureOverrides.delete(owner); };
    }

    /** @param {string} viewRef @param {CameraFeedViewOptions} options */
    registerView(viewRef, options) {
        if (this.disposed) throw new Error('摄像头画面服务已销毁');
        const target = new WebGLRenderTarget(480, 300, { type: HalfFloatType, generateMipmaps: false });
        const material = new MeshBasicMaterial({ map: target.texture, depthTest: false, depthWrite: false, toneMapped: false });
        const quad = new Mesh(new PlaneGeometry(2, 2), material);
        const composite = new Scene();
        composite.add(quad);
        const view = { viewRef, options, target, quad, composite, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1), lastRender: -Infinity, dirty: true, hasFrame: false };
        this.views.add(view);
        return {
            update: /** @param {Partial<CameraFeedViewOptions>} next */ next => { view.options = { ...view.options, ...next }; view.dirty = true; },
            select: nextRef => { if (view.viewRef !== nextRef) view.hasFrame = false; view.viewRef = nextRef; view.subjectId = null; view.source = null; view.dirty = true; },
            invalidate: () => { view.dirty = true; },
            getStatus: () => this.status(view),
            dispose: () => this.removeView(view)
        };
    }

    invalidate(viewRef = null) {
        for (const view of this.views) if (!viewRef || view.viewRef === viewRef) view.dirty = true;
    }

    /** @returns {CameraFeedState} */
    status(view) { return { viewRef: view.viewRef, hasFrame: view.hasFrame, sampleTime: view.sampleTime, subjectId: view.subjectId, diagnostic: view.diagnostic || '', connected: this.sources.has(view.viewRef), paused: !!view.paused, offline: !this.sources.has(view.viewRef) || !!view.offline }; }

    capture(view, source, frame, now, aspect) {
        const renderer = this.scene.renderer.instance;
        const camera = frame.camera;
        if (!camera) return;
        const restores = [];
        const originalAspect = camera.aspect;
        const originalProjection = camera.projectionMatrix.clone();
        const originalProjectionInverse = camera.projectionMatrixInverse.clone();
        try {
            if (camera.isPerspectiveCamera) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
            camera.updateMatrixWorld();
            for (const object of frame.hiddenObjects || []) {
                const visible = object.visible;
                restores.push(() => { object.visible = visible; });
                object.visible = false;
            }
            for (const { mesh, material } of frame.materialOverrides || []) {
                const original = mesh.material;
                restores.push(() => { mesh.material = original; });
                mesh.material = material;
            }
            for (const prepare of this.captureOverrides.values()) {
                const restore = prepare(camera);
                if (restore) restores.push(restore);
            }
            withRendererState(renderer, () => {
                if (renderer.xr) renderer.xr.enabled = false;
                if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;
                view.target.viewport.set(0, 0, 480, 300);
                view.target.scissorTest = false;
                renderer.setRenderTarget(view.target);
                renderer.autoClear = false;
                renderer.clear(true, true, true);
                renderer.render(this.scene.scene, camera);
            });
            view.source = source;
            view.subjectId = frame.subjectId;
            view.sampleTime = frame.sampleTime;
            view.revision = frame.revision;
            view.lastRender = now;
            view.dirty = false;
            view.hasFrame = true;
            source.onFrame?.({ viewRef: view.viewRef, subjectId: frame.subjectId, sampleTime: frame.sampleTime });
        } finally {
            for (const restore of restores.reverse()) restore();
            if (camera.isPerspectiveCamera) camera.aspect = originalAspect;
            camera.projectionMatrix.copy(originalProjection);
            camera.projectionMatrixInverse.copy(originalProjectionInverse);
        }
    }

    render(now = performance.now()) {
        if (this.disposed) return;
        const renderer = this.scene.renderer.instance;
        const canvas = renderer.domElement.getBoundingClientRect();
        renderer.getSize(this.size);
        for (const view of this.views) {
            const rect = view.options.getRect?.();
            const placement = cameraFeedRect(rect, canvas, this.size, view.options.getClipRect?.());
            const diagnostic = !placement?.visible ? '画面区域不在三维画布覆盖范围内' : placement.clipped ? '画面区域被三维画布边界裁切' : '';
            if (view.diagnostic !== diagnostic) { view.diagnostic = diagnostic; view.options.onDiagnostic?.(diagnostic); }
            if (!placement?.visible) { this.notifyView(view); continue; }
            const source = this.sources.get(view.viewRef);
            try {
                const frame = source?.getFrame();
                view.paused = frame?.paused;
                view.offline = frame?.offline;
                if (frame?.camera) {
                    const switched = !view.hasFrame || view.source !== source || view.subjectId !== frame.subjectId;
                    // revision 仅表示源显式重新采样（例如暂停回放跳转），普通 dirty 不覆盖暂停/离线末帧。
                    const resampled = frame.revision !== undefined && view.revision !== frame.revision;
                    const active = !frame.offline && !frame.paused;
                    if (switched || resampled || active && now - view.lastRender >= 100 && (view.dirty || frame.sampleTime !== view.sampleTime)) {
                        this.capture(view, source, frame, now, rect.width / rect.height);
                    }
                }
                if (view.hasFrame) withRendererState(renderer, () => {
                    renderer.setRenderTarget(null);
                    renderer.setViewport(...placement.viewport);
                    renderer.setScissor(...placement.scissor);
                    renderer.setScissorTest(true);
                    renderer.autoClear = false;
                    renderer.toneMapping = NoToneMapping;
                    renderer.render(view.composite, view.camera);
                });
            } catch (error) { view.diagnostic = error.message; view.options.onDiagnostic?.(error.message); }
            this.notifyView(view);
        }
    }

    notifyView(view) {
        const status = this.status(view);
        const signature = JSON.stringify(status);
        if (signature !== view.statusSignature) { view.statusSignature = signature; view.options.onState?.(status); }
    }

    removeView(view) {
        if (!this.views.delete(view)) return;
        view.target.dispose();
        view.quad.geometry.dispose();
        view.quad.material.dispose();
    }

    dispose() {
        this.disposed = true;
        for (const view of this.views) this.removeView(view);
        this.sources.clear();
        this.listeners.clear();
        this.captureOverrides.clear();
    }
}
