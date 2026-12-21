import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { withRendererState } from './RendererState.js';

/** 场景唯一主后期入口；组件只登记管线或阶段，不替换 renderer.render。 */
export class SceneRenderServices {
    constructor(scene) {
        this.scene = scene;
        this.pipeline = null;
        this.stages = new Map();
        this.listeners = new Set();
        this.invalidations = new Set();
        this.layers = new Map();
        this.cameraLayers = new Set();
        this.size = new Vector2();
        this.revision = 0;
        this.disposed = false;
        this.displayContrast = 1;
        this.displaySamples = 0;
    }

    registerPipeline(owner, pipeline) {
        if (this.disposed) throw new Error('渲染服务已销毁');
        if (this.pipeline && this.pipeline.owner !== owner) throw new Error('场景只能启用一个主后期组件');
        this.pipeline = { owner, ...pipeline };
        this.disposeFallback();
        this.syncStages();
        return () => {
            if (this.pipeline?.owner !== owner) return;
            this.pipeline = null;
            this.notifyPipelineChange();
        };
    }

    registerStage(owner, pass, { order = 0 } = {}) {
        if (this.disposed) throw new Error('渲染服务已销毁');
        const stage = { pass, order };
        this.stages.set(owner, stage);
        this.syncStages();
        return () => {
            if (this.stages.get(owner) !== stage) return;
            this.stages.delete(owner);
            this.syncStages();
        };
    }

    syncStages() {
        this.disposeFallback();
        this.pipeline?.setStages?.([...this.stages.values()].sort((a, b) => a.order - b.order).map(stage => stage.pass));
        this.invalidate('stages');
        this.notifyPipelineChange();
    }

    onPipelineChange(listener) { this.listeners.add(listener); listener(this.getSceneTarget()); return () => this.listeners.delete(listener); }
    notifyPipelineChange() { for (const listener of this.listeners) listener(this.getSceneTarget()); }
    getSceneTarget() { return this.pipeline?.getSceneTarget?.() || null; }
    getColorGrading() { return this.pipeline?.getColorGrading?.(); }
    configureDisplay({ displayContrast = 1, displaySamples = 0 }) {
        if (this.displayContrast === displayContrast && this.displaySamples === displaySamples) return;
        this.displayContrast = displayContrast;
        this.displaySamples = displaySamples;
        this.disposeFallback();
    }
    onInvalidate(listener) { this.invalidations.add(listener); return () => this.invalidations.delete(listener); }
    acquireCameraLayer(owner, layer) {
        const entry = { owner, layer, release: this.acquireObjectLayer(owner, this.scene.camera.instance, layer) };
        this.cameraLayers.add(entry);
        return () => { entry.release(); this.cameraLayers.delete(entry); };
    }
    replaceCamera(previous, next) {
        for (const entry of this.cameraLayers) entry.release();
        next.layers.mask = previous.layers.mask;
        for (const entry of this.cameraLayers) entry.release = this.acquireObjectLayer(entry.owner, next, entry.layer);
        this.invalidate('camera');
    }
    acquireObjectLayer(owner, object, layer) {
        let entries = this.layers.get(object);
        if (!entries) { entries = new Map(); this.layers.set(object, entries); }
        let entry = entries.get(layer);
        if (!entry) { entry = { owners: new Set(), enabled: object.layers.isEnabled(layer) }; entries.set(layer, entry); }
        entry.owners.add(owner);
        object.layers.enable(layer);
        return () => {
            entry.owners.delete(owner);
            if (!entry.owners.size) { if (!entry.enabled) object.layers.disable(layer); entries.delete(layer); }
            if (!entries.size) this.layers.delete(object);
        };
    }
    invalidate(reason = 'scene') {
        this.revision++;
        this.pipeline?.invalidate?.(reason);
        for (const listener of this.invalidations) listener(reason);
        this.scene.getRuntimeService('cameraFeeds')?.invalidate();
    }

    resize() {
        this.pipeline?.resize?.();
        if (this.fallback) {
            const renderer = this.scene.renderer.instance;
            renderer.getSize(this.size);
            this.fallback.setPixelRatio(renderer.getPixelRatio());
            this.fallback.setSize(this.size.x, this.size.y);
        }
        this.invalidate('resize');
    }

    render(scene, camera) {
        if (this.disposed) return;
        const renderer = this.scene.renderer.instance;
        const adjustDisplay = this.displayContrast !== 1;
        withRendererState(renderer, () => {
            if (this.pipeline && this.pipeline.enabled?.() !== false) this.pipeline.render(scene, camera);
            else if (this.stages.size || adjustDisplay || this.displaySamples > 0) {
                if (!this.fallback) {
                    const samples = Math.min(this.displaySamples, renderer.capabilities.maxSamples);
                    const target = samples ? new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples }) : undefined;
                    this.fallback = new EffectComposer(renderer, target);
                    this.fallbackRender = new RenderPass(scene, camera);
                    this.fallbackOutput = new OutputPass();
                    this.fallback.addPass(this.fallbackRender);
                    for (const { pass } of [...this.stages.values()].sort((a, b) => a.order - b.order)) this.fallback.addPass(pass);
                    this.fallback.addPass(this.fallbackOutput);
                    if (adjustDisplay) {
                        this.fallbackDisplay = new ShaderPass(displayContrastShader);
                        this.fallbackDisplay.uniforms.amount.value = this.displayContrast - 1;
                        this.fallback.addPass(this.fallbackDisplay);
                    }
                    this.resize();
                }
                this.fallbackRender.camera = camera;
                const { info } = renderer;
                const aggregateDrawCalls = info.autoReset && (adjustDisplay || this.displaySamples > 0);
                if (aggregateDrawCalls) {
                    info.reset();
                    info.autoReset = false;
                }
                try { this.fallback.render(); }
                finally { if (aggregateDrawCalls) info.autoReset = true; }
            } else renderer.render(scene, camera);
            this.scene.getRuntimeService('cameraFeeds')?.render();
        });
    }

    disposeFallback() {
        this.fallback?.dispose();
        this.fallbackOutput?.dispose();
        this.fallbackRender?.dispose();
        this.fallbackDisplay?.dispose();
        this.fallbackDisplay = null;
        this.fallback = null;
    }

    dispose() {
        this.disposed = true;
        for (const entry of this.cameraLayers) entry.release();
        this.cameraLayers.clear();
        this.disposeFallback();
        this.pipeline = null;
        this.stages.clear();
        this.listeners.clear();
        this.invalidations.clear();
        for (const [object, entries] of this.layers) for (const [layer, entry] of entries) if (!entry.enabled) object.layers.disable(layer);
        this.layers.clear();
    }
}

const displayContrastShader = {
    uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
    vertexShader: `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform sampler2D tDiffuse;
uniform float amount;
varying vec2 vUv;
void main() {
    vec4 display = texture2D(tDiffuse, vUv);
    vec3 rgb = display.a > 0.0 ? display.rgb / display.a : vec3(0.0);
    vec3 curve = 4.0 * rgb * (1.0 - rgb) * (rgb - 0.5);
    gl_FragColor = vec4(display.rgb + curve * amount * display.a, display.a);
}`
};
