import * as THREE from 'three';

const owners = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
const baseKey = 'w3dVisualMaterialBase';
const modelEvents = ['loadComplete', 'bakedLightingApplied', 'surfaceProfileApplied', 'loadError', 'bakedLightingError'];

/** 场景级视觉联动只保存状态；天空、PMREM 和后期仍由被引用的原生组件管理。 */
export class VisualCoordinator {
    constructor(owner) {
        this.owner = owner;
        this.state = 'idle';
        this.materials = new Map();
        this.modelSubscriptions = new Map();
        this.version = 0;
        this.pending = Promise.resolve();
    }

    status() {
        const { visualPreset, visual } = this.owner.config;
        const clocks = this.bindings ? [this.bindings.clouds, ...this.bindings.waters].map(component => ({ ref: component.config?.id || component.name, ...component.getAnimationState() })) : [];
        return { state: this.state, preset: visualPreset, error: this.error || null, waiting: this.waiting || [], clock: clone(visual.clock), clocks, materials: this.materials.size, cloudsRef: visual.cloudsRef, postProcessingRef: visual.postProcessingRef, modelRefs: [...visual.modelRefs], waterRefs: [...visual.waterRefs] };
    }

    publish(state, error = null, waiting = []) {
        this.state = state; this.error = error; this.waiting = waiting;
        const status = this.status(), key = JSON.stringify(status);
        if (key !== this.lastState) { this.lastState = key; this.owner.emit('visualStateChanged', status); }
        if (state === 'error') this.owner.emit('visualError', this.status());
    }

    resolve(ref) {
        const found = (this.owner.scene.componentManager?.getAll() || []).filter(component => component.name === ref || component.config?.id === ref);
        if (found.length > 1) throw new Error(`组件引用不唯一: ${ref}`);
        return found[0];
    }

    dependencies() {
        const { visual } = this.owner.config;
        const clouds = visual.cloudsRef && this.resolve(visual.cloudsRef), post = visual.postProcessingRef && this.resolve(visual.postProcessingRef);
        const models = visual.modelRefs.map(ref => this.resolve(ref));
        const waters = visual.waterRefs.map(ref => this.resolve(ref));
        const waiting = [];
        if (!clouds) waiting.push(visual.cloudsRef ? `等待天空组件 ${visual.cloudsRef}` : '请绑定天空组件');
        else if (typeof clouds.setSkyEnvironmentIntensity !== 'function' || typeof clouds.getAnimationState !== 'function' || typeof clouds.restoreAnimationState !== 'function') throw new Error('天空引用必须指向支持装饰时钟快照的 WeatherClouds');
        if (!post) waiting.push(visual.postProcessingRef ? `等待后期组件 ${visual.postProcessingRef}` : '请绑定后期组件');
        else if (typeof post.setVisualPreset !== 'function' || !post.constructor.visualPresets) throw new Error('后期引用必须指向 PostProcessing');
        if (!models.length) waiting.push('请绑定厂区模型组件');
        models.forEach((model, index) => {
            if (model && typeof model.getMaterialStatus !== 'function') throw new Error(`模型引用不是 ModelLoader: ${visual.modelRefs[index]}`);
            const status = model?.getMaterialStatus();
            const error = status?.surface?.error || status?.baked?.error || model?.loadError?.message;
            if (error) throw new Error(`${visual.modelRefs[index]}: ${error}`);
            if (!model?.model || model.isLoading || status?.surface?.state === 'loading' || status?.baked?.state === 'loading') waiting.push(`等待模型材质 ${visual.modelRefs[index]}`);
        });
        waters.forEach((water, index) => {
            if (!water) waiting.push(`等待水面组件 ${visual.waterRefs[index]}`);
            else if (typeof water.setRefractionSource !== 'function' || typeof water.getAnimationState !== 'function' || typeof water.restoreAnimationState !== 'function') throw new Error(`水面引用必须是支持装饰时钟快照的 WaterEffect: ${visual.waterRefs[index]}`);
        });
        return { clouds, post, models, waters, waiting };
    }

    configure() {
        const version = ++this.version;
        this.pending = this.pending.then(async () => {
            if (version !== this.version || this.owner.isDisposed) return;
            try { await this.apply(version); }
            catch (error) {
                if (version === this.version) {
                    let message = error.message;
                    try { await this.release(); } catch (restoreError) { message += `；恢复组件失败：${restoreError.message}`; }
                    this.publish('error', message);
                }
            }
        });
        return this.pending;
    }

    syncModelSubscriptions(models) {
        const current = new Set(models.filter(Boolean));
        this.modelSubscriptions.forEach((unsubscribe, model) => {
            if (current.has(model)) return;
            unsubscribe(); this.modelSubscriptions.delete(model);
        });
        current.forEach(model => {
            if (this.modelSubscriptions.has(model)) return;
            const refresh = () => { if (!this.owner.isDisposed) this.configure(); };
            modelEvents.forEach(event => model.on(event, refresh));
            this.modelSubscriptions.set(model, () => modelEvents.forEach(event => model.off(event, refresh)));
        });
    }

    clearModelSubscriptions() {
        this.modelSubscriptions.forEach(unsubscribe => unsubscribe());
        this.modelSubscriptions.clear();
    }

    async apply(version) {
        const owner = this.owner;
        if (owner.config.visualPreset === 'weather' || owner.visible === false) { await this.release(); return; }
        const dependencies = this.dependencies();
        const key = JSON.stringify([owner.config.visual.cloudsRef, owner.config.visual.postProcessingRef, owner.config.visual.modelRefs, owner.config.visual.waterRefs]);
        if (this.saved && (this.bindingKey !== key || this.bindings.clouds !== dependencies.clouds || this.bindings.post !== dependencies.post || this.bindings.models.some((model, index) => model !== dependencies.models[index]) || this.bindings.waters.some((water, index) => water !== dependencies.waters[index]))) await this.release();
        if (version !== this.version || owner.isDisposed) return;
        // 等待材质期间也订阅资源事件，暂停动画时不依赖 delta 重试才能完成绑定。
        this.syncModelSubscriptions(dependencies.models);
        if (dependencies.waiting.length) { this.publish('waiting', null, dependencies.waiting); return; }
        const scene = owner.scene.scene, renderer = owner.scene.renderer.instance;
        if (!this.saved) {
            if (owners.has(owner.scene) && owners.get(owner.scene) !== this) throw new Error('场景视觉模式已由另一气象组件控制');
            if (scene.userData.weatherSkyOwner && scene.userData.weatherSkyOwner !== dependencies.clouds) throw new Error('场景已有另一晴空环境，请绑定该 WeatherClouds 组件');
            const clocks = new Map([dependencies.clouds, ...dependencies.waters].map(component => [component, component.getAnimationState()]));
            owners.set(owner.scene, this);
            this.bindings = dependencies; this.bindingKey = key;
            this.saved = { fog: scene.fog, exposure: renderer.toneMappingExposure, toneMapping: renderer.toneMapping, backgroundIntensity: scene.backgroundIntensity, directLight: scene.userData.directLight, shadows: renderer.shadowMap.enabled, lights: new Map(), clouds: clone(dependencies.clouds.config), post: clone(dependencies.post.config), clocks };
            if (owner.config.visual.isolateSceneLights) scene.traverse(object => {
                if (object.isLight && object !== owner._ambientLight && object !== owner._sunLight) { this.saved.lights.set(object, object.visible); object.visible = false; }
            });
            this.hemisphere = new THREE.HemisphereLight('#dceeff', '#7b8760', 0.38);
            owner.componentScene.add(this.hemisphere);
        }
        this.publish('loading');
        const original = owner.config.visualPreset === 'original';
        const { visual } = owner.config;
        scene.userData.directLight = owner._sunLight;
        owner._ambientLight.visible = owner._sunLight.visible = true;
        owner._ambientLight.color.set('#e7f2ff'); owner._ambientLight.intensity = original ? 0.14 : 0.1;
        owner._sunLight.color.set(original ? '#fff6e9' : '#fff4e4'); owner._sunLight.intensity = original ? 2.5 : 3.2;
        owner._sunLight.position.fromArray(visual.sunPosition); owner._sunTarget.position.set(0, 0, 0); owner._sunLight.castShadow = false;
        this.hemisphere.color.set('#dceeff'); this.hemisphere.groundColor.set(original ? '#7b8760' : '#89917c'); this.hemisphere.intensity = 0.38;
        for (const light of [owner._ambientLight, owner._sunLight, this.hemisphere]) { light.layers.disableAll(); visual.lightLayers.forEach(layer => light.layers.enable(layer)); }
        renderer.shadowMap.enabled = false;
        scene.backgroundIntensity = 1;
        scene.fog = new THREE.Fog(visual.fog.color, visual.fog.near, visual.fog.far);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        const clouds = dependencies.clouds;
        if (clouds.config.renderMode !== 'sky' || clouds.config.enabled === false || JSON.stringify(clouds.config.sunDirection) !== JSON.stringify(visual.sunPosition)) clouds.updateConfig({ enabled: true, renderMode: 'sky', sunDirection: visual.sunPosition, postProcessing: { enabled: false } });
        clouds.setSkyEnvironmentIntensity(visual.environmentIntensity);
        this.syncClock();
        await dependencies.post.setVisualPreset(original ? 'original' : owner.config.visualPreset === 'structure' ? 'neutral' : 'daylight', { profile: 'alumina' });
        if (version !== this.version || owner.isDisposed) return;
        renderer.toneMappingExposure = original ? 1 : 0.95;
        this.applyMaterials(original);
        owner.scene.getRuntimeService('render')?.invalidate('visual-preset');
        this.publish('ready'); owner.emit('visualReady', this.status()); owner.emit('visualPresetChanged', this.status());
    }

    syncClock() {
        const { clock } = this.owner.config.visual;
        if (!this.bindings) return;
        for (const component of [this.bindings.clouds, ...this.bindings.waters]) {
            component.setAnimationTime(clock.timeSeconds);
            component.setAnimationPaused(clock.paused);
        }
    }

    applyMaterials(original) {
        this.bindings.models.forEach(model => model.model.traverse(mesh => {
            if (!mesh.isMesh || mesh.userData.waterEffect) return;
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
                if (!Number.isFinite(material.roughness) || !Number.isFinite(material.envMapIntensity)) continue;
                if (!this.materials.has(material)) {
                    const base = material.userData[baseKey] || { environment: material.envMapIntensity, roughness: material.roughness };
                    material.userData[baseKey] = base;
                    const disposed = () => { this.materials.delete(material); material.removeEventListener('dispose', disposed); };
                    material.addEventListener('dispose', disposed);
                    this.materials.set(material, { ...base, disposed });
                }
                const base = this.materials.get(material);
                material.envMapIntensity = original ? base.environment : base.environment * 1.1;
                material.roughness = original ? base.roughness : Math.max(0.2, base.roughness * 0.95);
            }
        }));
    }

    update(delta = 0) {
        this.retryElapsed = (this.retryElapsed || 0) + delta;
        if (this.retryElapsed < 0.25 || !['waiting', 'ready'].includes(this.state)) return;
        this.retryElapsed = 0;
        if (this.state === 'waiting') { this.configure(); return; }
        try {
            const next = this.dependencies();
            if (next.waiting.length || next.clouds !== this.bindings.clouds || next.post !== this.bindings.post || next.models.some((model, index) => model !== this.bindings.models[index]) || next.waters.some((water, index) => water !== this.bindings.waters[index])) this.configure();
        } catch (error) { this.publish('error', error.message); }
    }

    async release() {
        this.clearModelSubscriptions();
        if (!this.saved) { this.publish('idle'); return; }
        const owner = this.owner, scene = owner.scene.scene, renderer = owner.scene.renderer.instance, saved = this.saved, bindings = this.bindings;
        this.saved = null; this.bindings = null;
        this.materials.forEach((base, material) => {
            material.envMapIntensity = base.environment; material.roughness = base.roughness;
            delete material.userData[baseKey]; material.removeEventListener('dispose', base.disposed);
        });
        this.materials.clear();
        this.hemisphere?.removeFromParent(); this.hemisphere = null;
        if (owners.get(owner.scene) === this) {
            scene.fog = saved.fog; scene.backgroundIntensity = saved.backgroundIntensity;
            if (scene.userData.directLight === owner._sunLight) scene.userData.directLight = saved.directLight;
            saved.lights.forEach((visible, light) => { light.visible = visible; });
            owner._ambientLight.visible = owner._sunLight.visible = false;
            try {
                if (!bindings.clouds.isDisposed) bindings.clouds.updateConfig(saved.clouds);
                if (!bindings.post.isDisposed) await bindings.post.updateConfig(saved.post);
            } finally {
                const clockErrors = [];
                saved.clocks.forEach((clock, component) => {
                    if (component.isDisposed) return;
                    try { component.restoreAnimationState(clock); }
                    catch (error) { clockErrors.push(error); }
                });
                renderer.shadowMap.enabled = saved.shadows; renderer.toneMapping = saved.toneMapping; renderer.toneMappingExposure = saved.exposure;
                owners.delete(owner.scene);
                owner.scene.getRuntimeService('render')?.invalidate('visual-release');
                if (clockErrors.length) throw new AggregateError(clockErrors, '装饰时钟恢复失败');
            }
        }
        this.publish('idle');
    }

    dispose() { this.version++; return this.release(); }
}
