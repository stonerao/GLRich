import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EarthScene } from './Scene';
import { loadEarthTextures } from './textures';
import { parseEarthData } from './model';

export interface EarthState { loading: boolean; error: string; invalid: number; points: number; flights: number }
export class EarthController {
    readonly scene = new Scene(); readonly camera = new PerspectiveCamera(45, 1, 1, 100000);
    renderer!: WebGLRenderer; controls!: OrbitControls; earth?: EarthScene;
    private assets?: Awaited<ReturnType<typeof loadEarthTextures>>; private abort = new AbortController();
    private observer?: ResizeObserver; private intersection?: IntersectionObserver; private motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    private disposed = false; private visible = true; private sized = false; private frame = 0; private last = 0; private frames = 0;
    private data: unknown; private signature: string | undefined; private state: EarthState = { loading: true, error: '', invalid: 0, points: 0, flights: 0 };
    constructor(private host: HTMLElement, private notify: (state: EarthState) => void) {
        try {
            this.camera.position.set(0, 30, -250); this.renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); host.appendChild(this.renderer.domElement);
            this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.autoRotateSpeed = 3; this.controls.enableDamping = true; this.controls.dampingFactor = .05; this.controls.enableZoom = true; this.controls.minDistance = 100; this.controls.maxDistance = 300; this.controls.enablePan = false;
            this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(host);
            this.intersection = new IntersectionObserver(entries => { this.visible = entries[0]?.isIntersecting ?? true; this.schedule(); }); this.intersection.observe(host);
            document.addEventListener('visibilitychange', this.schedule); this.motion.addEventListener('change', this.schedule); this.resize(); void this.load();
        } catch (reason) { this.dispose(); throw reason; }
    }
    private publish(state: Partial<EarthState>) { if (!this.disposed) { this.state = { ...this.state, ...state }; this.notify(this.state); } }
    private async load() {
        try { const assets = await loadEarthTextures(this.abort.signal); if (this.disposed) { assets.dispose(); return; } this.assets = assets; this.rebuild(); this.schedule(); }
        catch (reason) { if (!this.disposed) this.publish({ loading: false, error: reason instanceof Error ? reason.message : '地球资源加载失败' }); }
    }
    private rebuild() {
        if (!this.assets) return;
        try {
            const data = parseEarthData(this.data), next = new EarthScene(data, this.assets.textures), old = this.earth; this.earth = next; this.scene.add(next.group); if (old) { this.scene.remove(old.group); old.dispose(); }
            this.publish({ loading: false, error: '', invalid: data.invalid, points: data.points, flights: next.flights.length });
        } catch (reason) { this.publish({ loading: false, error: reason instanceof Error ? reason.message : '地球数据更新失败' }); }
    }
    updateData(data: unknown) {
        if (this.disposed) throw Error('地球实例已关闭'); const signature = JSON.stringify(data); if (signature === this.signature) return;
        this.signature = signature; this.data = data; this.rebuild();
    }
    resize() {
        if (this.disposed) return; const width = this.host.clientWidth, height = this.host.clientHeight; this.sized = width > 0 && height > 0;
        if (this.sized) { const side = Math.min(width, height); this.renderer.setSize(side, side); this.camera.aspect = 1; this.camera.updateProjectionMatrix(); } this.schedule();
    }
    private schedule = () => {
        const active = !this.disposed && this.visible && this.sized && !document.hidden && Boolean(this.earth);
        if (!active) { cancelAnimationFrame(this.frame); this.frame = 0; this.last = 0; return; }
        if (!this.frame) this.frame = requestAnimationFrame(this.render);
    };
    private render = (time: number) => {
        this.frame = 0; if (this.disposed) return;
        const seconds = this.last ? Math.min(.1, (time - this.last) / 1000) : 0; this.last = time; this.earth?.update(seconds, !this.motion.matches); this.controls.update(); this.renderer.render(this.scene, this.camera); this.frames++; this.schedule();
    };
    snapshot() { return { ...this.state, disposed: this.disposed, frames: this.frames, camera: this.camera.position.toArray(), rotation: this.earth?.earthGroup.rotation.y ?? null, scale: this.earth?.group.scale.x ?? null, size: [this.renderer?.domElement.clientWidth, this.renderer?.domElement.clientHeight], textures: this.renderer?.info.memory.textures, geometries: this.renderer?.info.memory.geometries }; }
    dispose() {
        if (this.disposed) return; this.disposed = true; this.abort.abort(); cancelAnimationFrame(this.frame); this.frame = 0; this.observer?.disconnect(); this.intersection?.disconnect(); document.removeEventListener('visibilitychange', this.schedule); this.motion.removeEventListener('change', this.schedule);
        this.earth?.dispose(); this.earth = undefined; this.scene.clear(); this.assets?.dispose(); this.assets = undefined; this.controls?.dispose(); this.renderer?.dispose(); this.renderer?.forceContextLoss(); this.renderer?.domElement.remove();
    }
}
