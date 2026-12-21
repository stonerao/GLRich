import * as THREE from 'three';
import { Label3D } from '../../../markers/Label3D/Label3D.js';
import { getCameraModeManager } from '../../../controls/shared/CameraModeManager.js';
import { validateIndustrialTracking } from './config.js';
import { compileModel, instantiateModel, resolveComponent, disposeOwnedVisual } from './models.js';
import { createSelectionFence } from './fence.js';
import { OperationPaths } from './paths.js';
import { EntityVisibility } from './visibility.js';

export class IndustrialTracker {
    constructor(owner) {
        this.owner = owner; this.assets = new Map(); this.version = 0; this.state = 'waiting'; this.labelKeys = new Map();
        this.paths = new OperationPaths(this);
        this.visibility = new EntityVisibility(() => (this.snapshot?.objects || []).filter(row => this.config.types.includes(row.type)).map(row => row.id));
        this.manager = getCameraModeManager(owner.scene);
        this.manager.register(owner, { mode: 'entity-follow', orbitEnabled: true, deactivate: () => owner.unfollowEntity() });
        this.onControlsStart = () => { if (this.cameraSaved) owner.unfollowEntity(); };
        owner.scene.controls?.instance?.addEventListener('start', this.onControlsStart);
        this.policy = { dragThreshold: 5, layers: [2, 3], filterIntersection: (hit, ray) => this.acceptHit(hit, ray), priority: hit => hit.object.userData.isLabel3D ? 1 : 0 };
    }

    async mount() {
        this.labels = new Label3D(this.owner.scene, { name: `${this.owner.name}_labels`, globalConfig: { ...Label3D.templatePresets.operations }, layout: { mode: 'operations' } });
        this.owner.root.add(this.labels); await this.labels.onMounted(); this.configure();
    }

    get config() { return this.owner.config.industrial; }

    configure(settingsOnly = false) {
        validateIndustrialTracking(this.config); this.lastSample = null;
        const cameraLayers = [...new Set([this.config.renderLayer, this.config.labelLayer])];
        if (JSON.stringify(cameraLayers) !== JSON.stringify(this.cameraLayers)) {
            this.releaseCameraLayers?.forEach(release => release());
            const render = this.owner.scene.getRuntimeService('render');
            // 原始画面绕过后期管线，实体和标签仍需由相机显式接收各自的渲染层。
            this.releaseCameraLayers = cameraLayers.map(layer => render.acquireCameraLayer(this, layer));
            this.cameraLayers = cameraLayers;
        }
        this.paths.reset();
        if (!settingsOnly) {
            this.version++; this.assetKey = null; this.failedKey = null;
            this.assets.clear(); this.releaseFollow(); this.error = null; this.state = 'waiting';
            this.owner.entities.forEach(record => { record.visualRoot?.removeFromParent(); record.visualRoot = null; this.clearFence(record); });
        }
        this.policy.dragThreshold = this.config.picking.dragThreshold; this.policy.layers = [this.config.renderLayer, this.config.labelLayer];
        if (this.labels) {
            this.labels.config.layout.category = this.config.category; this.labels.config.layout.bounds = this.config.labels.bounds;
            for (const sprite of this.labels.labelSprites.values()) {
                sprite.layers.set(this.config.labelLayer); sprite.userData.presentation?.leader?.layers.set(this.config.labelLayer);
            }
        }
    }

    normalize(raw, historical = false) {
        if (!raw || typeof raw.id !== 'string' || !raw.id) throw new Error('工业实体必须具有实际配置中的 ID');
        const position = Array.isArray(raw.position) ? raw.position : [raw.position?.x, raw.position?.y, raw.position?.z];
        if (!position.every(Number.isFinite)) throw new Error(`工业实体坐标无效: ${raw.id}`);
        const source = raw.raw || raw;
        return { id: raw.id, type: source.type, name: source.name, position, rotation: { yaw: source.heading ?? raw.rotation?.yaw ?? 0, pitch: source.pitch || 0, roll: source.roll || 0 }, visible: source.visible !== false, scale: 1, color: source.color || '#ffffff', raw: source, data: source.data || {}, lastDataAt: historical ? this.owner._history?.at || 0 : this.snapshot?.operations.seconds || 0 };
    }

    bind() {
        const runtime = this.owner.scene.getRuntimeService('industrial');
        if (runtime !== this.runtime) {
            this.unsubscribe?.(); this.runtime = runtime; this.snapshot = null; this.lastSample = null;
            this.unsubscribe = runtime?.subscribe(snapshot => { this.snapshot = snapshot; }, { frames: true });
        }
        if (!runtime || !this.snapshot) { this.waitingReason = '等待工业业务会话'; this.state = 'waiting'; return; }
        const factory = resolveComponent(this.owner.scene, this.config.factoryModelRef);
        if (factory?.loadError) { this.fail(factory.loadError); return; }
        if (factory?.isLoading) { this.waitingReason = '等待厂区模型加载'; this.state = 'loading'; return; }
        if ((this.config.picking.occlusion || this.config.types.includes('device')) && !factory?.model) { this.waitingReason = '等待厂区模型引用'; this.state = 'waiting'; return; }
        this.factory = factory?.model || null;
        const references = new Map();
        for (const type of this.config.types.filter(type => type !== 'device')) {
            const config = this.config.models[type], component = resolveComponent(this.owner.scene, config.modelRef);
            if (config.modelRef && !component?.model || !config.modelRef && !config.url) { this.waitingReason = `等待 ${type} 模型资源`; this.state = 'waiting'; return; }
            if (component?.isLoading) { this.waitingReason = `等待 ${type} 模型加载`; this.state = 'loading'; return; }
            if (component?.loadError) { this.fail(component.loadError); return; }
            references.set(type, component?.model || null);
        }
        const key = JSON.stringify([this.factory?.uuid, [...references].map(([type, model]) => [type, model?.uuid, this.config.models[type]])]);
        if (key === this.failedKey) return;
        if (key === this.assetKey) { if (this.assets.size === references.size) { this.state = 'ready'; this.waitingReason = ''; } return; }
        this.assetKey = key; this.state = 'loading'; const version = ++this.version;
        this.assets.clear(); this.owner.entities.forEach(record => { record.visualRoot?.removeFromParent(); record.visualRoot = null; this.clearFence(record); });
        this.loading = Promise.all([...references].map(async ([type, model]) => {
            const config = this.config.models[type];
            const source = model || (await this.owner.modelLoader.load(config.url)).scene;
            if (!source) throw new Error(`实体模型资源无场景: ${type}`);
            return [type, compileModel(source, config)];
        })).then(entries => {
            if (version !== this.version || this.disposed) return;
            this.assets = new Map(entries); this.state = 'ready'; this.waitingReason = ''; this.error = null;
            this.owner.entities.forEach(record => this.apply(record)); this.owner.emit('modelReady', this.status()); this.invalidate();
        }).catch(error => { if (version === this.version && !this.disposed) { this.failedKey = key; this.fail(error); } });
    }

    updateState() {
        if (this.disposed) return false;
        try {
            this.bind();
            if (!this.snapshot) { this.owner.root.visible = false; return false; }
            const sampleKey = `${this.snapshot.sessionId}:${this.snapshot.generation}:${this.snapshot.version}:${this.snapshot.operations.seconds}`;
            if (sampleKey !== this.lastSample) {
                const entities = this.snapshot.objects.filter(row => this.config.types.includes(row.type)).map(row => this.normalize(row));
                this.owner._liveEntities.clear(); entities.forEach(entity => this.owner._liveEntities.set(entity.id, entity));
                if (!this.owner._history) this.owner._renderEntities(entities, { replace: true, immediate: true });
                this.lastSample = sampleKey;
            }
            this.owner.root.visible = this.state === 'ready' && this.snapshot.mode === 'operations' && this.owner.visible !== false;
            return this.owner.root.visible;
        } catch (error) { this.fail(error); return false; }
    }

    update() {
        if (this.disposed) return;
        try {
            if (!this.updateState()) { this.releaseFollow(); return; }
            const camera = this.owner.scene.camera.instance, target = this.owner.scene.controls?.instance?.target || new THREE.Vector3();
            const far = this.config.aggregation.enabled && camera.position.distanceTo(target) > this.config.aggregation.distance;
            const people = new Map();
            for (const record of this.owner.entities.values()) {
                const item = record.raw, selected = record.id === this.owner.selectedEntityId;
                const category = this.config.category;
                const typeVisible = category === 'all' || item.type === category || category === 'inspection' && ['drone', 'robot'].includes(item.type);
                const visible = record.visible && typeVisible && (!this.config.entityIds.length || this.config.entityIds.includes(record.id)) && this.visibility.allows(record.id);
                record.effectiveVisible = visible;
                if (!visible && selected) this.owner.clearSelection();
                if (!visible && (this.owner._runtimeFollow?.entityId === record.id || this.owner.config.follow?.enabled && this.owner.config.follow.entityId === record.id)) this.owner.unfollowEntity();
                record.group.visible = visible && !(far && item.type === 'person' && !selected && !item.issue && !item.offline);
                if (visible && item.type === 'person') { if (!people.has(item.area)) people.set(item.area, []); people.get(item.area).push(record); }
                record.stale = item.offline === true;
                this.apply(record);
                this.syncLabel(record.id, item, record.group, { x: 0, y: 0, z: 0 }, selected && visible);
                if (!record.group.visible) this.labels?.hideLabel(record.id);
                record.fence?.userData.updateTime?.(this.time);
                if (record.fence) record.fence.visible = visible && selected;
            }
            this.syncClusters(people, far);
            this.paths.update();
            this.follow(); this.owner.entities.forEach(record => record.visualRoot?.userData.lod.update(camera));
            this.labels?.onUpdate(0); this.invalidatePicking();
        } catch (error) { this.fail(error); }
    }

    get time() { return this.owner._history?.at ?? this.snapshot?.operations.seconds ?? 0; }

    isEntityVisible(id) { return this.owner.root.visible && this.owner.entities.get(id)?.effectiveVisible === true; }
    getVisibilityState() {
        return this.visibility.snapshot([...this.owner.entities.values()].map(record => ({ id: record.id, visible: this.isEntityVisible(record.id), rendered: this.owner.root.visible && record.group.visible,
            sourceVisible: record.visible, categoryVisible: this.config.category === 'all' || this.config.category === record.type || this.config.category === 'inspection' && ['drone', 'robot'].includes(record.type) })));
    }
    changeVisibility(change) {
        if (change) { this.paths.reset(); this.update(); this.owner.emit('visibilityChange', this.getVisibilityState()); this.invalidatePicking(); this.invalidate(); }
        return this.getVisibilityState();
    }
    setVisibleEntities(ids, options) { return this.changeVisibility(this.visibility.setVisibleEntities(ids, options)); }
    setEntityVisible(id, visible, options) { return this.changeVisibility(this.visibility.setEntityVisible(id, visible, options)); }
    restoreVisibility(owner) { return this.changeVisibility(this.visibility.restore(owner)); }

    apply(record) {
        record.group.position.copy(record.currentPosition); record.group.rotation.set(record.currentPitch, record.currentYaw, record.currentRoll);
        if (!record.visualRoot && this.assets.has(record.type)) {
            record.visualRoot = instantiateModel(this.assets.get(record.type), record.id, this.config.renderLayer, this.owner.eventEmitter); record.group.add(record.visualRoot);
        }
        if (record.raw.type === 'device' && record.selected && this.config.selection.deviceFence && !record.fence && this.factory) {
            const bounds = new THREE.Box3();
            for (const name of record.raw.meshNames || []) { const node = this.factory.getObjectByName(name); if (!node) throw new Error(`装置选框节点不存在: ${name}`); bounds.expandByObject(node); }
            if (!bounds.isEmpty()) { record.fence = createSelectionFence(bounds, { animated: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches }); record.fence.traverse(object => object.layers.set(this.config.labelLayer)); this.owner.root.add(record.fence); }
        }
        if (record.fence) record.fence.visible = record.selected && this.config.selection.deviceFence;
    }

    syncLabel(id, item, parent, position, selected = false) {
        if (!this.labels) return;
        if (!this.config.labels.enabled) { this.labels.hideLabel(id); return; }
        this.labels.config.selectedId = this.owner.selectedEntityId;
        const signature = JSON.stringify([Math.floor(this.time), selected, item.name, item.status, item.issue, item.offline, item.color, item.area, item.route?.name, item.role, item.driver, item.inspectionTarget, item.count, item.issues, item.disconnected]);
        if (signature === this.labelKeys.get(id)) { this.labels.showLabel(id); return; }
        this.labelKeys.set(id, signature);
        const row = { id, label: item.name, position, parent, content: { entity: item }, config: { useLocalPosition: true }, userData: item.type === 'cluster' ? { clusterArea: item.area, clusterPosition: { ...position } } : {} };
        const promise = this.labels.labelDataMap.has(id) ? this.labels.updateLabel(id, row) : this.labels.createLabel(row);
        promise.then(() => {
            if (this.disposed) return;
            const sprite = this.labels.labelSprites.get(id);
            if (sprite) { sprite.layers.set(this.config.labelLayer); sprite.userData.presentation?.leader?.layers.set(this.config.labelLayer); sprite.userData.eventEmitter = this.owner.eventEmitter; sprite.userData.__w3dRealtimeEntityId = item.type === 'cluster' ? '' : id; }
            if (item.type !== 'cluster' && !this.owner.entities.get(id)?.group.visible || item.type === 'cluster' && !this.clusterIds?.has(id)) this.labels.hideLabel(id);
            this.invalidatePicking();
        }).catch(error => this.fail(error));
    }

    syncClusters(groups, far) {
        const previous = this.clusterIds || new Set(), next = new Set();
        if (far) for (const [area, records] of groups) {
            const id = `cluster-${area}`, position = { x: 0, y: 0, z: 0 };
            records.forEach(record => { for (const axis of ['x', 'y', 'z']) position[axis] += record.currentPosition[axis] / records.length; });
            this.syncLabel(id, { id, type: 'cluster', area, name: area, status: '人员聚合', count: records.length, issues: records.filter(record => record.raw.issue).length, disconnected: records.filter(record => record.raw.offline).length, color: '#86dcd7' }, this.owner.root, position);
            const label = this.labels.labelSprites.get(id); if (label) { label.position.set(position.x, position.y + 2.1, position.z); label.userData.presentation.anchor.copy(label.position); label.userData.clusterPosition = position; this.labels.showLabel(id); }
            next.add(id);
        }
        previous.forEach(id => { if (!next.has(id)) this.labels.hideLabel(id); }); this.clusterIds = next;
    }

    clearFence(record) { disposeOwnedVisual(record.fence); record.fence = null; }
    remove(record) { record.visualRoot?.removeFromParent(); record.visualRoot = null; this.clearFence(record); if (this.labels?.labelDataMap.has(record.id)) this.labels.removeLabel(record.id); this.labelKeys.delete(record.id); record.group.removeFromParent(); }

    getInteractiveObjects() {
        if (!this.owner.root.visible) return [];
        const labels = (this.labels?.getInteractiveObjects() || []).filter(object => {
            const id = object.userData.labelId || object.userData.__w3dRealtimeEntityId;
            return this.owner.entities.get(id)?.group.visible || this.clusterIds?.has(id);
        });
        const models = [...this.owner.entities.values()].filter(record => record.group.visible && record.visualRoot).map(record => { const lod = record.visualRoot.userData.lod; return lod.levels[lod.getCurrentLevel()].object; });
        return [...labels, ...models];
    }

    acceptHit(hit, ray) {
        if (!this.config.picking.occlusion || hit.object.userData.isLabel3D && hit.object.material.depthTest === false || !this.factory) return true;
        const mask = ray.layers.mask;
        try {
            ray.layers.mask = this.config.picking.occluderLayers.reduce((value, layer) => value | (1 << layer), 0);
            const blocker = ray.intersectObject(this.factory, true).find(intersection => {
                const material = Array.isArray(intersection.object.material) ? intersection.object.material[intersection.face.materialIndex] : intersection.object.material;
                return material && !material.transparent && !material.alphaTest;
            });
            return !blocker || blocker.distance >= hit.distance - this.config.picking.epsilon;
        } finally { ray.layers.mask = mask; }
    }

    follow() {
        const follow = this.owner._runtimeFollow || this.owner.config.follow;
        if (!(this.owner._runtimeFollow || follow.enabled)) { this.releaseFollow(); return; }
        const record = this.owner.entities.get(follow.entityId); if (!record || record.type === 'device' || !record.group.visible) { this.releaseFollow(); return; }
        const camera = this.owner.scene.camera.instance, controls = this.owner.scene.controls.instance;
        if (!this.cameraSaved) {
            this.manager.requestActivate(this.owner);
            this.cameraSaved = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: controls.target.clone(), fov: camera.fov, near: camera.near, far: camera.far, exposure: this.owner.scene.renderer.instance.toneMappingExposure };
            this.followPosition = record.group.position.clone();
        }
        const delta = record.group.position.clone().sub(this.followPosition); camera.position.add(delta); controls.target.add(delta); controls.update?.(); this.followPosition.copy(record.group.position);
    }

    releaseFollow() {
        if (!this.cameraSaved) return;
        if (this.manager.activeComponent !== this.owner) { this.cameraSaved = null; this.followPosition = null; return; }
        const camera = this.owner.scene.camera.instance, controls = this.owner.scene.controls.instance, saved = this.cameraSaved;
        camera.position.copy(saved.position); camera.quaternion.copy(saved.quaternion); camera.fov = saved.fov; camera.near = saved.near; camera.far = saved.far; camera.updateProjectionMatrix();
        controls.target.copy(saved.target); controls.update?.(); this.owner.scene.renderer.instance.toneMappingExposure = saved.exposure;
        this.cameraSaved = null; this.followPosition = null; this.manager.requestDeactivate(this.owner);
    }

    focus(position, offset) {
        this.owner.unfollowEntity(); this.manager.requestActivate(this.owner);
        const camera = this.owner.scene.camera.instance, controls = this.owner.scene.controls.instance;
        camera.position.copy(position).add(offset); controls.target.copy(position); controls.update?.();
        this.manager.requestDeactivate(this.owner);
    }

    status() {
        const labels = this.labels?.getLayoutState() || null, error = this.error || (this.config.labels.enabled && labels?.error) || null;
        const ready = this.state === 'ready' && !error && (!this.config.labels.enabled || labels?.ready === true);
        return { state: error ? 'error' : this.state === 'ready' && !ready ? 'loading' : this.state, ready, error, waitingReason: this.waitingReason || '', timeDomain: 'operations', sourceTime: this.time, sessionId: this.snapshot?.sessionId || null, selectedId: this.owner.selectedEntityId, category: this.config.category, count: this.owner.entities.size, clusters: this.clusterIds?.size || 0, labels, visibility: this.getVisibilityState(), lod: [...this.owner.entities.values()].filter(record => record.visualRoot).map(record => ({ id: record.id, level: record.visualRoot.userData.lod.getCurrentLevel() })) };
    }
    fail(error) { if (this.disposed) return; this.error = error?.message || String(error); this.state = 'error'; this.owner.emit('modelError', { message: this.error }); }
    invalidatePicking() { this.owner.scene.eventSystem?.invalidateInteractiveCache(); }
    invalidate() { this.owner.scene.getRuntimeService('render')?.invalidate('industrial-tracker'); }
    dispose() { this.disposed = true; this.version++; this.unsubscribe?.(); this.owner.scene.controls?.instance?.removeEventListener('start', this.onControlsStart); this.releaseFollow(); this.manager.unregister(this.owner); this.paths.dispose(); this.visibility.dispose(); this.owner.entities.forEach(record => this.remove(record)); this.labels?.onDispose(); this.labels?.removeFromParent(); this.labels?.componentScene.removeFromParent(); this.releaseCameraLayers?.forEach(release => release()); this.assets.clear(); }
}
