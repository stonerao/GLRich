import { Component } from '@w3d/core';
import * as THREE from 'three';
import { createWaterMaterial } from './material.js';
import { resolveWaterConfig } from './presets.js';
import { extractWaterSurfaces } from './surfaces.js';
import { WaterReflections } from './reflections.js';
import { createDefaultConfig } from '../../catalog/descriptors/WaterEffect.js';
import { validateAnimationState } from '../shared/animationState.js';
import { restoreMaterialBinding } from '../shared/materialBinding.js';
export class WaterEffect extends Component {
    static defaultConfig = createDefaultConfig();

    onMounted() {
        this.surfaces = [];
        this.bindings = [];
        this.reflections = new WaterReflections(this.scene.scene, this.config);
        this.time = 0;
        this.externalAnimationTime = null;
        this.animationPaused = false;
        this.timeUniform = { value: 0 };
        this.boundWorld = new THREE.Matrix4();
        this.sunDirection = new THREE.Vector3();
        this.sunTarget = new THREE.Vector3();
        this.sunColor = new THREE.Color();
        this.lightLayers = new Map();
        if (this.config.geometryType === 'plane') this.createPlane();
        const render = this.scene.getRuntimeService('render');
        this.releaseLayer = render.acquireCameraLayer(this, this.config.layer);
        this.releaseTarget = render.onPipelineChange(target => { this.setRefractionSource(target); this.setColorGrading(render.getColorGrading()); });
        this.releaseInvalidation = render.onInvalidate(reason => {
            this.reflections.invalidate();
            if (['component-add', 'component-remove', 'scene-config'].includes(reason)) this.syncLightLayers();
        });
        this.syncLightLayers();
        this.previewMaterial = new THREE.MeshBasicMaterial({ color: this.config.color || '#345b68' });
        this.releaseCapture = this.scene.getRuntimeService('cameraFeeds').registerCaptureOverride(this, () => {
            const bindings = this.surfaces.map(({ mesh }) => ({ mesh, material: mesh.material }));
            bindings.forEach(({ mesh }) => { mesh.material = this.previewMaterial; });
            return () => bindings.forEach(({ mesh, material }) => { mesh.material = material; });
        });
        this.ready = this.plane ? Promise.resolve() : new Promise(resolve => { this.resolveReady = resolve; });
    }

    createPlane() {
        this.plane = new THREE.Mesh(
            new THREE.PlaneGeometry(this.config.width, this.config.height).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ name: 'Water' })
        );
        this.plane.position.fromArray(this.config.position);
        this.componentScene.add(this.plane);
        this.bindModel(this.plane);
    }

    syncLightLayers() {
        const service = this.scene.getRuntimeService('render');
        const lights = new Set();
        this.scene.scene.traverse(object => {
            if (!object.isLight) return;
            lights.add(object);
            if (!this.lightLayers.has(object)) this.lightLayers.set(object, service.acquireObjectLayer(this, object, this.config.layer));
        });
        for (const [light, release] of this.lightLayers) if (!lights.has(light)) { release(); this.lightLayers.delete(light); }
    }

    resolveSurface(surface) {
        const width = surface.bounds.max.x - surface.bounds.min.x;
        const length = surface.bounds.max.z - surface.bounds.min.z;
        const name = `${surface.source.name} ${surface.source.parent?.name || ''}`;
        const ratio = Math.max(width, length) / Math.max(0.0001, Math.min(width, length));
        const rule = (this.config.surfaceRules || []).find(rule => (!rule.nameIncludes || name.includes(rule.nameIncludes)) && (rule.minAspectRatio == null || ratio > rule.minAspectRatio));
        const result = { ...rule?.config };
        if (rule?.flowAlongLongestEdge) result.flowDirection = width > length ? [1, 0] : [0, 1];
        return result;
    }

    bindModel(model, resolveConfig = undefined) {
        const loader = this.config.geometryType === 'model' ? this.scene.get(this.config.modelRef) : null;
        this.observeModelSource(loader);
        if (loader?.model === model && loader.getMaterialBindingState && !loader.getMaterialBindingState().ready) return [];
        this.clearBindings();
        this.reflections = new WaterReflections(this.scene.scene, this.config);
        model.updateWorldMatrix(true, true);
        this.boundModel = model;
        this.boundWorld.copy(model.matrixWorld);
        this.resolveSurfaceConfig = resolveConfig;
        const targets = [];
        model.traverse((mesh) => {
            if (!mesh.isMesh || mesh.userData.waterEffect === true) return;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const indices = materials.flatMap((material, index) => {
                const matches = this.config.materialNames
                    ? this.config.materialNames.includes(material.name)
                    : /^(?:水|water)(?:\.\d+)?$/i.test(material.name);
                return matches ? [index] : [];
            });
            if (indices.length) targets.push({ mesh, materials, indices });
        });
        for (const { mesh, materials, indices } of targets) {
            const hidden = materials.map((material, index) => {
                if (!indices.includes(index)) return material;
                const replacement = material.clone();
                replacement.visible = false;
                return replacement;
            });
            const installed = Array.isArray(mesh.material) ? hidden : hidden[0];
            this.bindings.push({ mesh, material: mesh.material, installed: Array.isArray(installed) ? [...installed] : installed, hidden: indices.map((index) => hidden[index]) });
            mesh.material = installed;
            for (const surface of extractWaterSurfaces(mesh, indices)) {
                const context = { ...surface, source: mesh };
                const options = { ...this.resolveSurface(context), ...resolveConfig?.(context) };
                const config = resolveWaterConfig({ ...this.config, ...options });
                const group = config.reflection ? this.reflections.group(surface.level) : null;
                const center = surface.bounds.getCenter(new THREE.Vector3());
                const material = createWaterMaterial(config, center.x * 0.17 + center.z * 0.23, this.timeUniform);
                const water = new THREE.Mesh(surface.geometry, material);
                water.name = `${mesh.name || 'water'}_surface_${this.surfaces.length}`;
                water.receiveShadow = true;
                water.layers.set(config.layer);
                water.visible = this.visible;
                water.userData.waterEffect = true;
                water.onBeforeRender = (renderer, scene, camera, _geometry, activeMaterial) => {
                    if (activeMaterial !== material || scene.overrideMaterial) return;
                    const uniforms = material.uniforms;
                    if (group) {
                        const reflection = this.reflections.render(group, renderer, camera, surface.bounds);
                        uniforms.reflectionMap.value = reflection.reflector.getRenderTarget().texture;
                        uniforms.reflectionMatrix.value = reflection.matrix;
                        uniforms.hasReflection.value = reflection.ready;
                    }
                    uniforms.cameraNear.value = camera.near;
                    uniforms.cameraFar.value = camera.far;
                    uniforms.orthographicCamera.value = camera.isOrthographicCamera === true;
                    const target = renderer.getRenderTarget();
                    if (target) uniforms.resolution.value.set(target.width, target.height);
                    else renderer.getDrawingBufferSize(uniforms.resolution.value);
                };
                mesh.add(water);
                this.reflections.surfaces.push(water);
                this.surfaces.push({ ...surface, mesh: water, source: mesh, config });
            }
        }
        this.water = this.surfaces[0]?.mesh || null;
        this.setRefractionSource(this.refractionSource);
        this.setColorGrading(this.colorGrading);
        this.resolveReady?.();
        this.scene.getRuntimeService('render')?.invalidate('water-bind');
        this.emit('bound', { surfaces: this.surfaces });
        return this.surfaces;
    }

    setRefractionSource(target) {
        this.refractionSource = target;
        this.surfaces.forEach(({ mesh }) => {
            const uniforms = mesh.material.uniforms;
            uniforms.sceneColor.value = target?.texture || null;
            uniforms.sceneDepth.value = target?.depthTexture || null;
            uniforms.hasRefraction.value = Boolean(target?.depthTexture);
        });
    }

    setColorGrading({ enabled = false, warmth = 0, saturation = 1, contrast = 1 } = {}) {
        this.colorGrading = { enabled, warmth, saturation, contrast };
        this.surfaces.forEach(({ mesh }) => {
            mesh.material.uniforms.grading.value.set(
                enabled ? warmth : 0,
                enabled ? saturation : 1,
                enabled ? contrast : 1
            );
        });
    }

    advanceTime(delta) {
        if (this.externalAnimationTime !== null) this.time = this.externalAnimationTime;
        else if (!this.animationPaused) this.time += Math.max(0, Number(delta) || 0) * this.config.animationSpeed;
        this.timeUniform.value = this.time;
    }

    setAnimationTime(time) { this.externalAnimationTime = time == null ? null : Math.max(0, Number(time) || 0); }
    setAnimationPaused(paused) { this.animationPaused = !!paused; }
    /** @returns {import('../shared/animationState.js').AnimationState} */
    getAnimationState() {
        return { mode: this.externalAnimationTime === null ? 'internal' : 'external', timeSeconds: this.time, externalTimeSeconds: this.externalAnimationTime, paused: this.animationPaused };
    }
    /** @param {import('../shared/animationState.js').AnimationState} state */
    restoreAnimationState(state) {
        validateAnimationState(state);
        this.time = state.timeSeconds;
        this.timeUniform.value = this.time;
        this.externalAnimationTime = state.externalTimeSeconds;
        this.animationPaused = state.paused;
    }

    onUpdate(delta) {
        if (this.config.geometryType === 'model' && this.config.modelRef) {
            this.syncModelBinding();
        }
        this.advanceTime(delta);
        this.reflections.update(delta);
        const sun = this.scene.scene.userData.directLight
            || this.scene.scene.children.find((light) => light.isDirectionalLight);
        if (sun) {
            sun.getWorldPosition(this.sunDirection);
            sun.target.getWorldPosition(this.sunTarget);
            this.sunDirection.sub(this.sunTarget).normalize();
            const previousSun = this.surfaces[0]?.mesh.material.uniforms;
            if (previousSun && (!previousSun.sunDirection.value.equals(this.sunDirection)
                || !previousSun.sunColor.value.equals(this.sunColor.copy(sun.color).multiplyScalar(sun.intensity)))) {
                this.reflections.invalidate();
            }
        }
        this.surfaces.forEach(({ mesh }) => {
            const uniforms = mesh.material.uniforms;
            if (sun) {
                uniforms.sunDirection.value.copy(this.sunDirection);
                uniforms.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
            }
        });
    }

    setVisible(visible = true, options = {}) {
        const result = super.setVisible(visible, options);
        this.surfaces?.forEach(({ mesh }) => { mesh.visible = result; });
        return result;
    }

    clearBindings() {
        this.surfaces.forEach(({ mesh }) => {
            mesh.removeFromParent();
            mesh.geometry.dispose();
            mesh.material.dispose();
        });
        this.surfaces.length = 0;
        this.bindings.forEach(({ mesh, material, installed, hidden }) => {
            restoreMaterialBinding(mesh, material, installed);
            hidden.forEach((replacement) => replacement.dispose());
        });
        this.bindings.length = 0;
        this.reflections.dispose();
        this.water = null;
        this.boundModel = null;
        this.boundMaterialRevision = null;
    }

    observeModelSource(loader) {
        if (loader !== this.observedModelLoader) {
            this.releaseModelSource?.();
            this.clearBindings();
            this.observedModelLoader = loader;
            const changing = () => this.clearBindings();
            loader?.on?.('materialsChanging', changing);
            this.releaseModelSource = () => loader?.off?.('materialsChanging', changing);
        }
    }

    syncModelBinding(force = false) {
        const loader = this.scene.get(this.config.modelRef);
        this.observeModelSource(loader);
        const state = loader?.getMaterialBindingState?.() || { ready: !loader?.isLoading, revision: 0 };
        const model = state.ready ? loader?.model : null;
        if (!model) { if (this.boundModel) this.clearBindings(); return []; }
        model.updateWorldMatrix(true, false);
        const replaced = this.bindings.some(({ mesh, installed }) => Array.isArray(installed)
            ? !Array.isArray(mesh.material) || mesh.material.length !== installed.length || mesh.material.some((material, index) => material !== installed[index])
            : mesh.material !== installed);
        if (force || replaced || model !== this.boundModel || state.revision !== this.boundMaterialRevision || !this.boundWorld.equals(model.matrixWorld)) {
            this.bindModel(model, this.resolveSurfaceConfig);
            this.boundMaterialRevision = state.revision;
        }
        return this.surfaces;
    }

    onDispose() {
        this.releaseModelSource?.();
        this.releaseLayer?.();
        this.releaseTarget?.();
        this.releaseInvalidation?.();
        this.releaseCapture?.();
        this.lightLayers.forEach(release => release());
        this.lightLayers.clear();
        this.previewMaterial?.dispose();
        this.clearBindings();
        this.plane?.geometry.dispose();
        this.plane?.material.dispose();
        this.componentScene.removeFromParent();
    }

    updateConfig(config) {
        const previousType = this.config.geometryType;
        if (config.layer !== undefined && config.layer !== this.config.layer) {
            this.releaseLayer?.();
            this.releaseLayer = this.scene.getRuntimeService('render').acquireCameraLayer(this, config.layer);
            this.lightLayers.forEach(release => release());
            this.lightLayers.clear();
        }
        this.config = { ...this.config, ...config };
        this.syncLightLayers();
        if (previousType !== this.config.geometryType) {
            this.observeModelSource(null);
            this.clearBindings();
            this.boundModel = null;
            this.plane?.removeFromParent();
            this.plane?.geometry.dispose();
            this.plane?.material.dispose();
            this.plane = null;
            if (this.config.geometryType === 'plane') this.createPlane();
            this.scene.getRuntimeService('render')?.invalidate('water-source');
            return;
        }
        if (this.plane) {
            this.plane.geometry.dispose();
            this.plane.geometry = new THREE.PlaneGeometry(this.config.width, this.config.height).rotateX(-Math.PI / 2);
            this.plane.position.fromArray(this.config.position);
        }
        this.refreshBindings();
    }

    refreshBindings() {
        if (this.config.geometryType === 'model') return this.syncModelBinding(true);
        if (this.boundModel) return this.bindModel(this.boundModel, this.resolveSurfaceConfig);
        return [];
    }
}

export default WaterEffect;
