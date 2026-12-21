import * as THREE from 'three';
import { Component } from '@w3d/core';
import { createDefaultConfig, methodDefinitions, eventDefinitions } from '../../catalog/defaults/InstancedVegetation.js';
import { configuration, validateInstances } from './configuration.js';
import { captureGrassMask, generateTreePoints } from './distribution.js';
import { prepareTreeParts, disposeTreeParts, releaseLoadedModel } from './parts.js';
import { bakeCanopy } from './canopy.js';
import { createTreeInstances } from './instances.js';
import { createTerrain } from './terrain.js';

export class InstancedVegetation extends Component {
    static defaultConfig = createDefaultConfig();
    static methodDefinitions = methodDefinitions;
    static eventDefinitions = eventDefinitions;

    onMounted() {
        this.config = configuration(this.config);
        this.version = 0; this.points = []; this.byId = new Map(); this.ready = false; this.loading = false;
        this.canvas = this.scene.renderer.instance.domElement;
        this.pointerDown = event => { this.pointer = [event.clientX, event.clientY]; };
        this.pointerUp = event => this.pick(event);
        this.canvas.addEventListener('pointerdown', this.pointerDown);
        this.canvas.addEventListener('pointerup', this.pointerUp);
        this.onUpdate();
    }

    resolveFactory() {
        const ref = this.config.factoryModelRef, manager = this.scene.componentManager;
        const component = this.scene.get(ref) || [...manager.components.values(), ...manager.pendingComponents.values()].find(item => item.uuid === ref || item.config?.id === ref);
        return component?.isLoading ? null : component?.model || null;
    }

    get render() { return { scene: this.scene.scene, camera: this.scene.camera.instance, renderer: this.scene.renderer.instance }; }
    invalidate() { this.scene.getRuntimeService('render')?.invalidate?.('vegetation'); }

    onUpdate() {
        this.componentScene.visible = this.visible !== false && this.config.enabled;
        if (!this.config.enabled) return;
        const factory = this.resolveFactory();
        if (!this.started || factory !== this.factory) { this.factory = factory; this.reload(); }
        this.instances?.update();
    }

    async reload() {
        const version = ++this.version;
        this.started = true; this.ready = false; this.error = ''; this.loading = false;
        this.release();
        this.factory = this.resolveFactory();
        const config = this.config;
        if (!config.enabled) { this.waitingReason = '植被已停用'; return this.getStatus(); }
        if ((config.distribution === 'generated' || config.terrain.enabled) && !this.factory) { this.waitingReason = '等待厂区模型'; return this.getStatus(); }
        if (!config.treeUrl || config.atlas.mode === 'asset' && !config.atlas.url) { this.waitingReason = !config.treeUrl ? '等待树模型资源' : '等待树冠图集资源'; return this.getStatus(); }
        this.waitingReason = ''; this.loading = true;
        const resources = { parts: null, canopy: null, terrain: null, texture: null, instances: null, group: new THREE.Group() };
        let model;
        try {
            const results = await Promise.allSettled([
                this.scene.loaderManager.getModelLoader().load(config.treeUrl, undefined, config.treeFormat),
                config.atlas.mode === 'asset' ? this.scene.loaderManager.getTextureLoader().load(config.atlas.url) : Promise.resolve(null)
            ]);
            if (results[0].status === 'fulfilled') model = results[0].value.scene;
            if (results[1].status === 'fulfilled') resources.texture = results[1].value;
            for (const result of results) if (result.status === 'rejected') throw result.reason;
            if (version !== this.version || this.isDisposed) return this.getStatus();
            resources.parts = prepareTreeParts(model, config.treeHeight);
            const image = resources.texture?.image;
            if (image?.width && image?.height && Math.abs(image.width / image.height - 4 / 3) > 0.001) throw new Error('树冠图集必须为四列三行的 12 视角图集');
            if (resources.texture) resources.texture.colorSpace = config.atlas.colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
            resources.canopy = bakeCanopy(resources.parts, this.render, THREE, { ...config.atlas, treeHeight: config.treeHeight, texture: resources.texture });
            const points = config.distribution === 'instances'
                ? config.instances.map(point => ({ ...point, position: new THREE.Vector3(...point.position) }))
                : generateTreePoints(captureGrassMask(this.factory, this.render.renderer, config.generation), config.generation, config.terrain);
            const byId = new Map(points.map((point, index) => [point.id, index]));
            for (const id of config.hiddenIds) if (!byId.has(id)) throw new Error(`隐藏树木引用不存在: ${id}`);
            resources.instances = createTreeInstances(points, resources.parts, resources.canopy, this.render, resources.group, config);
            resources.instances.setTreesVisible(config.hiddenIds.map(id => byId.get(id)), false);
            if (config.terrain.enabled) { resources.terrain = createTerrain(this.factory, config.terrain); resources.group.add(resources.terrain.mesh); }
            resources.group.traverse(object => object.layers.set(config.renderLayer));
            resources.group.name = '实例化植被';
            this.resources = resources; this.instances = resources.instances; this.points = points; this.byId = byId;
            this.componentScene.add(resources.group); this.ready = true; this.loading = false;
            this.emit('ready', this.getStatus()); this.invalidate();
        } catch (error) {
            if (version === this.version && !this.isDisposed) { this.error = error instanceof Error ? error.message : String(error); this.emit('loadError', { message: this.error }); }
        } finally {
            releaseLoadedModel(model);
            if (this.resources !== resources) this.disposeResources(resources);
            if (version === this.version) this.loading = false;
        }
        return this.getStatus();
    }

    setInstances(instances) { return this.updateConfig({ distribution: 'instances', instances: validateInstances(instances), hiddenIds: [] }); }
    getInstances(query = {}) {
        const records = this.points.map(point => this.getInstance(point.id));
        const filtered = records.filter(point => (query.visible === undefined || point.visible === query.visible) && (!query.search || `${point.id} ${point.index + 1}`.includes(String(query.search))));
        return filtered.slice(Math.max(0, query.offset || 0), query.limit === undefined ? undefined : Math.max(0, query.offset || 0) + Math.max(0, query.limit));
    }
    getInstance(id) {
        const index = typeof id === 'number' ? id : this.byId.get(id), point = this.points[index];
        return point ? { id: point.id, index, position: point.position.toArray(), scale: point.scale, rotation: point.rotation, tint: point.tint, visible: this.instances.getTree(index).visible } : null;
    }
    setInstanceVisible(id, visible) { return this.setInstancesVisible([id], visible); }
    setInstancesVisible(ids, visible) {
        if (!this.ready || !Array.isArray(ids) || typeof visible !== 'boolean') throw new Error('植被尚未就绪或显隐参数无效');
        const records = ids.map(id => { const point = this.getInstance(id); if (!point) throw new Error(`树木不存在: ${id}`); return point; });
        this.instances.setTreesVisible([...new Set(records.map(point => point.index))], visible);
        this.config.hiddenIds = this.points.filter((_, index) => !this.instances.getTree(index).visible).map(point => point.id);
        this.emit('visibilityChange', { ids: records.map(point => point.id), visible, hiddenIds: [...this.config.hiddenIds] });
        this.invalidate(); return this.getStatus();
    }
    resetVisibility() { return this.setInstancesVisible([...this.config.hiddenIds], true); }
    getBounds(id) {
        if (!this.ready) return null;
        const records = id === undefined ? this.getInstances() : [this.getInstance(id)];
        if (records.some(point => !point)) return null;
        const bounds = new THREE.Box3(), pointBounds = new THREE.Box3(), width = this.resources.canopy.width;
        for (const point of records) {
            pointBounds.setFromCenterAndSize(new THREE.Vector3(...point.position).add(new THREE.Vector3(0, this.config.treeHeight * point.scale / 2, 0)), new THREE.Vector3(width * point.scale, this.config.treeHeight * point.scale, width * point.scale));
            bounds.union(pointBounds);
        }
        return bounds.isEmpty() ? null : { min: bounds.min.toArray(), max: bounds.max.toArray() };
    }
    getStatus() { return { ready: this.ready, loading: this.loading, waitingReason: this.waitingReason || '', error: this.error || null, ...(this.instances?.getStatus() || { trees: 0, hidden: 0, near: 0, far: 0, chunks: 0 }) }; }

    pick(event) {
        const start = this.pointer; this.pointer = null;
        if (!this.ready || !this.config.enabled || !this.visible || !this.config.interactive || !start || event.button !== 0 || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
        const rect = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
        ray.layers.set(this.config.renderLayer);
        ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), this.render.camera);
        this.componentScene.updateWorldMatrix(true, true);
        const nearHit = ray.intersectObjects(this.instances.near.filter(mesh => mesh.visible), false)[0];
        let closest = nearHit?.distance ?? Infinity, index = nearHit?.object.userData.vegetationIndex(nearHit.instanceId);
        // 远景顶点在 shader 朝向相机，CPU 拾取使用相同相机平面，不依赖未旋转的原始平面。
        const right = new THREE.Vector3().setFromMatrixColumn(this.render.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.render.camera.matrixWorld, 1);
        const normal = new THREE.Vector3().crossVectors(right, up), plane = new THREE.Plane(), hit = new THREE.Vector3(), local = new THREE.Vector3();
        this.resources.canopy.geometry.computeBoundingBox();
        const bounds = this.resources.canopy.geometry.boundingBox;
        for (const chunk of this.instances.chunks.values()) for (const candidate of chunk.active) {
            const point = this.points[candidate];
            plane.setFromNormalAndCoplanarPoint(normal, point.position);
            if (!ray.ray.intersectPlane(plane, hit)) continue;
            local.subVectors(hit, point.position).divideScalar(point.scale);
            const x = local.dot(right), y = local.dot(up), distance = hit.distanceTo(ray.ray.origin);
            if (x >= bounds.min.x && x <= bounds.max.x && y >= bounds.min.y && y <= bounds.max.y && distance < closest) { closest = distance; index = candidate; }
        }
        if (index !== undefined) this.emit('instanceSelected', this.getInstance(index));
    }

    validateConfig(next) {
        const value = { ...this.config, ...next };
        for (const key of ['generation', 'lod', 'atlas', 'shadow', 'terrain']) value[key] = { ...this.config[key], ...next[key] };
        return configuration(value);
    }
    updateConfig(next) {
        const value = this.validateConfig(next);
        const unchangedContent = Object.keys(value).every(key => ['hiddenIds', 'id', 'name'].includes(key) || JSON.stringify(value[key]) === JSON.stringify(this.config[key]));
        if (this.ready && unchangedContent) {
            const hidden = new Set(value.hiddenIds);
            for (const id of hidden) if (!this.byId.has(id)) throw new Error(`隐藏树木引用不存在: ${id}`);
            const show = this.config.hiddenIds.filter(id => !hidden.has(id));
            const hide = value.hiddenIds.filter(id => this.getInstance(id).visible);
            if (show.length) this.setInstancesVisible(show, true);
            if (hide.length) this.setInstancesVisible(hide, false);
            this.config = value;
            return Promise.resolve(this.getStatus());
        }
        this.config = value; return this.reload();
    }
    disposeResources(resources) { resources.instances?.dispose(); resources.terrain?.dispose(); disposeTreeParts(resources.parts); resources.canopy?.dispose(); resources.texture?.dispose(); resources.group.removeFromParent(); resources.group.clear(); }
    release() { if (this.resources) this.disposeResources(this.resources); this.resources = null; this.instances = null; this.points = []; this.byId = new Map(); }
    onDispose() { this.version++; this.release(); this.canvas?.removeEventListener('pointerdown', this.pointerDown); this.canvas?.removeEventListener('pointerup', this.pointerUp); }
}
