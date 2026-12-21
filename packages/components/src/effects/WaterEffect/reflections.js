import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { withRendererState } from '@w3d/core';

export class WaterReflections {
    constructor(scene, config) {
        this.scene = scene;
        this.config = config;
        this.groups = new Map();
        this.surfaces = [];
        this.geometry = new THREE.PlaneGeometry(1, 1);
        this.time = 0;
        this.frame = 0;
        this.updatedThisFrame = 0;
        this.cameraUpdates = new Map();
        this.visibility = [];
        this.background = scene.background;
    }

    group(level) {
        const key = Math.round(level * 100);
        if (!this.groups.has(key)) {
            this.groups.set(key, { level, views: new Map() });
        }
        return this.groups.get(key);
    }

    createView(level) {
        const reflector = new Reflector(this.geometry, {
            textureWidth: this.config.reflectionResolution,
            textureHeight: this.config.reflectionResolution,
            multisample: 0,
            clipBias: 0.0001
        });
        const texture = reflector.getRenderTarget().texture;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        reflector.rotation.x = -Math.PI / 2;
        reflector.position.y = level;
        reflector.updateMatrixWorld();
        return {
            reflector,
            matrix: new THREE.Matrix4(),
            inverse: reflector.matrixWorld.clone().invert(),
            cameraWorld: new THREE.Matrix4(),
            projection: new THREE.Matrix4(),
            lastTime: -Infinity,
            lastBackgroundTime: -Infinity,
            lastFrame: -1,
            ready: false,
            dirty: true,
            updates: 0
        };
    }

    update(delta) {
        this.time += delta;
        this.frame++;
        this.updatedThisFrame = 0;
        this.cameraUpdates.clear();
        if (this.background !== this.scene.background) this.invalidate();
        this.background = this.scene.background;
    }

    invalidate() {
        this.groups.forEach(({ views }) => {
            views.forEach((view) => { view.dirty = true; });
        });
    }

    render(group, renderer, camera, bounds) {
        let view = group.views.get(camera);
        if (!view) {
            view = this.createView(group.level);
            group.views.set(camera, view);
        }
        const updates = this.cameraUpdates.get(camera) || 0;
        // 相机各自保留画面和更新预算，避免主视图覆盖或饿死巡视副视图。
        if (this.rendering || view.lastFrame === this.frame
            || updates >= this.config.reflectionUpdatesPerFrame) return view;
        const cameraMoved = !view.cameraWorld.equals(camera.matrixWorld)
            || !view.projection.equals(camera.projectionMatrix);
        const distance = bounds.distanceToPoint(camera.position);
        const interval = distance > this.config.reflectionDistance
            ? this.config.reflectionInterval * 3
            : this.config.reflectionInterval;
        const backgroundTime = this.time;
        if (view.ready && !view.dirty && (this.time - view.lastTime < interval
            || this.config.reflectionStaticScene && !cameraMoved)) {
            if (!cameraMoved && this.config.reflectionBackgroundLayer !== null
                && backgroundTime - view.lastBackgroundTime >= this.config.reflectionBackgroundInterval) {
                this.renderBackground(view, renderer, camera);
                view.lastBackgroundTime = backgroundTime;
                view.lastFrame = this.frame;
                this.cameraUpdates.set(camera, updates + 1);
                this.updatedThisFrame++;
            }
            return view;
        }

        this.rendering = true;
        this.surfaces.forEach((mesh, index) => { this.visibility[index] = mesh.visible; });
        const background = this.scene.background;
        const reflectionCamera = view.reflector._getReflectionCamera(camera);
        reflectionCamera.layers.mask = this.config.reflectionLayers ?? camera.layers.mask;
        this.surfaces.forEach((mesh) => { mesh.visible = false; });
        this.scene.background = this.background;
        try {
            withRendererState(renderer, () => view.reflector.onBeforeRender(renderer, this.scene, camera));
            // Reflector 的矩阵使用自身局部坐标；水面采样使用模型的世界坐标。
            view.matrix.multiplyMatrices(view.reflector.material.uniforms.textureMatrix.value, view.inverse);
            view.cameraWorld.copy(camera.matrixWorld);
            view.projection.copy(camera.projectionMatrix);
            view.lastTime = this.time;
            view.lastBackgroundTime = backgroundTime;
            view.lastFrame = this.frame;
            view.ready = true;
            view.dirty = false;
            view.updates++;
            this.cameraUpdates.set(camera, updates + 1);
            this.updatedThisFrame++;
        } finally {
            this.scene.background = background;
            this.surfaces.forEach((mesh, index) => { mesh.visible = this.visibility[index]; });
            this.rendering = false;
        }
        return view;
    }

    renderBackground(view, renderer, camera) {
        return withRendererState(renderer, () => this.renderBackgroundLayer(view, renderer, camera));
    }

    renderBackgroundLayer(view, renderer, camera) {
        const reflectionCamera = view.reflector._getReflectionCamera(camera);
        const mask = reflectionCamera.layers.mask;
        const target = renderer.getRenderTarget();
        const background = this.scene.background;
        const autoClear = renderer.autoClear;
        const shadowAutoUpdate = renderer.shadowMap.autoUpdate;
        const xrEnabled = renderer.xr.enabled;
        this.rendering = true;
        try {
            // 保留反射目标中的建筑颜色与深度，仅在最远深度更新动态天空。
            reflectionCamera.layers.set(this.config.reflectionBackgroundLayer);
            this.scene.background = null;
            renderer.autoClear = false;
            renderer.shadowMap.autoUpdate = false;
            renderer.xr.enabled = false;
            renderer.setRenderTarget(view.reflector.getRenderTarget());
            withRendererState(renderer, () => renderer.render(this.scene, reflectionCamera));
        } finally {
            reflectionCamera.layers.mask = mask;
            this.scene.background = background;
            renderer.autoClear = autoClear;
            renderer.shadowMap.autoUpdate = shadowAutoUpdate;
            renderer.xr.enabled = xrEnabled;
            renderer.setRenderTarget(target);
            if (camera.viewport) renderer.state.viewport(camera.viewport);
            this.rendering = false;
        }
    }

    releaseCamera(camera) {
        this.groups.forEach(({ views }) => {
            views.get(camera)?.reflector.dispose();
            views.delete(camera);
        });
        this.cameraUpdates.delete(camera);
    }

    dispose() {
        this.groups.forEach(({ views }) => {
            views.forEach(({ reflector }) => reflector.dispose());
        });
        this.groups.clear();
        this.cameraUpdates.clear();
        this.visibility.length = 0;
        this.surfaces.length = 0;
        this.geometry.dispose();
    }
}
