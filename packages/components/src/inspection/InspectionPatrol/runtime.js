import * as THREE from 'three';
import { sampleClock } from '@w3d/industrial';
import { Label3D } from '../../markers/Label3D/Label3D.js';
import { droneModel, robotModel, updateInspectorModel } from './source/models.js';
import { PatrolCamera } from './camera.js';
import { PatrolTracks } from './tracks.js';
import { sensorFrame } from './sensor.js';
import { EntityVisibility } from '../../tracking/RealtimeEntityTracker/industrial/visibility.js';

const plain = value => value == null ? null : JSON.parse(JSON.stringify(value));
const categories = ['all', 'inspection', 'drone', 'robot', 'vehicle', 'person', 'device'];
const disposeModel = root => root?.traverse(object => {
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material?.dispose();
});

export class PatrolRuntime {
    constructor(owner) {
        this.owner = owner; this.scene = owner.scene; this.uuid = owner.uuid;
        this.options = owner.config.industrial;
        this.entries = new Map(); this.pending = new Map(); this.failed = new Set();
        this.visibility = new EntityVisibility(() => (this.snapshot?.objects || []).filter(item => this.accepts(item)).map(item => item.id));
        this.selectedId = ''; this.error = ''; this.disposed = false;
        this.tracks = { ...this.options.tracks };
        this.viewRef = this.options.viewRef || `inspection:${owner.config.id || owner.name}:selected`;
        this.camera = new PatrolCamera(this);
        this.paths = new PatrolTracks(this);
        this.policy = { dragThreshold: this.options.picking.dragThreshold,
            layers: [this.options.businessLayer, this.options.dynamicLayer],
            priority: hit => hit.object.userData.isLabel3D ? 1 : 0,
            filterIntersection: (hit, ray) => this.acceptHit(hit, ray) };
        this.click = event => {
            let object = event?.object || event?.intersect?.object;
            while (object) {
                const id = object.userData?.entityId || object.userData?.labelId;
                if (id && this.entries.has(id)) { this.select(id); break; }
                object = object.parent;
            }
        };
        owner.on('click', this.click);
        this.hidden = () => this.camera.exit();
        owner.on('hide', this.hidden);
    }

    async mount() {
        if (!categories.includes(this.options.category)) throw new Error('未知运行显示类别');
        if (!['procedural', 'url'].includes(this.options.modelSource)) throw new Error('巡视模型来源无效');
        if (this.options.modelSource === 'procedural' && this.options.modelPreset !== 'alumina') throw new Error('未知巡视程序模型预设');
        const render = this.scene.getRuntimeService('render');
        this.releaseCameraLayers = [...new Set([this.options.businessLayer, this.options.dynamicLayer])].map(layer => render.acquireCameraLayer(this, layer));
        if (this.options.labels) {
            this.labels = new Label3D(this.scene, {
                name: `${this.owner.name}:labels`, globalConfig: { ...Label3D.templatePresets.operations },
                layout: { mode: 'operations', category: this.options.category, bounds: this.options.labelBounds || null }
            });
            this.labels.onCreate(); this.owner.componentScene.add(this.labels);
            await this.labels.onMounted();
        }
        if (this.disposed) return;
        this.bindRuntime(); this.bindFeeds();
        await Promise.all([...this.pending.values()]);
        if (this.error) throw new Error(this.error);
    }

    visible() { return this.owner.visible !== false && this.owner.componentScene.visible !== false; }
    connected() { return !!this.runtime && !this.runtime.disposed && !!this.runtime.snapshot; }

    bindRuntime() {
        const runtime = this.scene.getRuntimeService?.('industrial');
        if (runtime === this.runtime) return;
        this.unsubscribe?.(); this.camera.exit();
        for (const id of [...this.entries.keys()]) this.removeEntry(id);
        this.generation = (this.generation || 0) + 1;
        this.pending.clear(); this.failed.clear(); this.error = ''; this.clockState = null; this.seekRevision = 0;
        this.runtime = runtime; this.snapshot = null; this.selectedId = '';
        if (runtime) this.unsubscribe = runtime.subscribe(snapshot => this.apply(snapshot), { frames: true });
    }

    bindFeeds() {
        const feeds = this.scene.getRuntimeService?.('cameraFeeds');
        if (feeds === this.feeds) return;
        this.unregisterFeed?.();
        this.feeds = feeds;
        this.unregisterFeed = feeds?.registerSource(this.viewRef, {
            label: `${this.owner.name} · 机载取景`,
            getFrame: () => sensorFrame(this, this.entries.get(this.camera.entityId || this.selectedId))
        });
    }

    accepts(item) {
        return ['drone', 'robot'].includes(item.type) && this.options.types.includes(item.type)
            && (!this.options.entityIds.length || this.options.entityIds.includes(item.id));
    }

    apply(snapshot) {
        if (this.disposed) return;
        const current = this.runtime.getSessionSnapshot();
        const clock = current?.state.operations;
        const seek = !!clock && !!this.clockState && clock.replay && !clock.playing
            && (!this.clockState.replay || Math.abs(clock.anchorSeconds - sampleClock(this.clockState, current.serverNowMs)) > 1e-7);
        this.clockState = clock;
        if (seek) { this.seekRevision = (this.seekRevision || 0) + 1; this.camera.needsSnap = true; }
        this.frameRevision = `${snapshot.sessionId}:${snapshot.generation}:${this.seekRevision || 0}`;
        this.snapshot = snapshot;
        const facts = snapshot.objects.filter(item => this.accepts(item));
        const ids = new Set(facts.map(item => item.id));
        for (const id of [...this.entries.keys()]) if (!ids.has(id)) this.removeEntry(id);
        for (const fact of facts) {
            const entry = this.entries.get(fact.id);
            if (entry) this.updateEntry(entry, fact);
            else if (!this.pending.has(fact.id) && !this.failed.has(fact.id)) {
                const generation = this.generation;
                const task = this.createEntry(fact).catch(error => {
                    if (!this.disposed && generation === this.generation) {
                        this.failed.add(fact.id); this.error = error.message; this.owner.emit('loadError', error);
                    }
                }).finally(() => { if (this.pending.get(fact.id) === task) this.pending.delete(fact.id); });
                this.pending.set(fact.id, task);
            }
        }
        if (this.selectedId && !this.entries.get(this.selectedId)?.root.visible) this.select(null);
        if (this.camera.entityId && !this.entries.get(this.camera.entityId)?.root.visible) this.camera.exit();
        this.paths.update(seek);
        const stamp = `${snapshot.generation}:${snapshot.version}:${Math.floor(snapshot.operations.seconds * 10)}`;
        if (stamp !== this.statusStamp) { this.statusStamp = stamp; this.owner.emit('patrolState', this.getStatus()); }
    }

    async createEntry(fact) {
        const generation = this.generation;
        let model;
        if (this.options.modelSource === 'url') {
            if (!this.owner.config.modelUrl) throw new Error('巡视 URL 模型尚未配置');
            const data = await this.scene.loaderManager.getModelLoader().load(this.owner.config.modelUrl);
            model = data.scene;
            model.scale.multiplyScalar(Number(this.owner.config.modelScale) || 1);
        } else model = fact.type === 'drone' ? droneModel(fact.color) : robotModel(fact.color);
        const current = this.snapshot?.objects.find(item => item.id === fact.id && this.accepts(item));
        if (this.disposed || this.generation !== generation || !current) { disposeModel(model); return; }
        const root = new THREE.Group(); root.name = fact.id; root.add(model);
        root.traverse(object => {
            object.userData.entityId = fact.id; object.userData.eventEmitter = this.owner.eventEmitter;
            object.layers.set(this.options.dynamicLayer);
        });
        this.owner.componentScene.add(root);
        const entry = { root, model, fact: current };
        this.entries.set(fact.id, entry);
        this.updateEntry(entry, current);
        if (this.labels) {
            await this.labels.createLabel({ id: fact.id, label: fact.name, parent: root,
                position: { x: 0, y: 0, z: 0 }, content: { entity: current }, config: { useLocalPosition: true } });
            this.tagLabel(fact.id);
        }
        this.scene.eventSystem?.invalidateInteractiveCache?.();
        this.paths.update(true);
        this.scene.getRuntimeService?.('render')?.invalidate('inspection-model');
    }

    updateEntry(entry, fact) {
        entry.fact = fact;
        entry.root.visible = fact.visible !== false && this.matchesCategory(fact.type) && this.visibility.allows(fact.id);
        this.syncLabelVisibility(fact.id);
        entry.root.position.fromArray(fact.position);
        // 旋翼/云台直接采样工业绝对时间，暂停、回放和跳转不累计本地相位。
        updateInspectorModel(entry.root, fact, this.snapshot.operations.seconds);
        entry.root.updateWorldMatrix(true, true);
        const labelStamp = JSON.stringify([fact.status, fact.battery, fact.height, fact.speed, fact.area,
            fact.inspectionTarget, fact.offline, fact.quality, Math.floor(fact.lastSeen), this.selectedId === fact.id]);
        if (this.labels?.labelSprites.has(fact.id) && labelStamp !== entry.labelStamp) {
            entry.labelStamp = labelStamp;
            this.labels.updateLabel(fact.id, { content: { entity: fact } }).then(() => this.tagLabel(fact.id))
                .catch(error => { this.error = error.message; });
        }
    }

    tagLabel(id) {
        const sprite = this.labels?.labelSprites.get(id);
        if (!sprite) return;
        sprite.userData.entityId = id; sprite.userData.eventEmitter = this.owner.eventEmitter;
        sprite.layers.set(this.options.businessLayer);
        sprite.userData.presentation?.leader?.layers.set(this.options.businessLayer);
        this.syncLabelVisibility(id);
    }

    syncLabelVisibility(id) {
        if (this.entries.get(id)?.root.visible) this.labels?.showLabel(id);
        else this.labels?.hideLabel(id);
    }

    getVisibilityState() {
        return this.visibility.snapshot([...this.entries.values()].map(entry => ({ id: entry.fact.id,
            visible: this.visible() && this.connected() && entry.root.visible, sourceVisible: entry.fact.visible !== false,
            categoryVisible: this.matchesCategory(entry.fact.type) })));
    }
    changeVisibility(changed) {
        if (changed) {
            for (const entry of this.entries.values()) this.updateEntry(entry, entry.fact);
            if (this.selectedId && !this.entries.get(this.selectedId)?.root.visible) this.select(null);
            if (this.camera.entityId && !this.entries.get(this.camera.entityId)?.root.visible) this.camera.exit();
            this.paths.update(true); this.labels?.onUpdate(0); this.feeds?.invalidate(this.viewRef);
            this.scene.eventSystem?.invalidateInteractiveCache?.();
            this.scene.getRuntimeService?.('render')?.invalidate('inspection-visibility');
            this.owner.emit('visibilityChange', this.getVisibilityState());
        }
        return this.getVisibilityState();
    }
    setVisibleEntities(ids, options) { return this.changeVisibility(this.visibility.setVisibleEntities(ids, options)); }
    setEntityVisible(id, visible, options) { return this.changeVisibility(this.visibility.setEntityVisible(id, visible, options)); }
    restoreVisibility(owner) { return this.changeVisibility(this.visibility.restore(owner)); }

    update(delta) {
        this.bindRuntime(); this.bindFeeds();
        if (!this.visible() || !this.connected()) this.camera.exit();
        else this.camera.update();
        this.labels?.onUpdate(delta);
        const viewId = this.camera.entityId;
        const sprite = this.labels?.labelSprites.get(viewId);
        if (sprite) {
            sprite.visible = false;
            if (sprite.userData.presentation?.leader) sprite.userData.presentation.leader.visible = false;
        }
    }

    select(id, updateView = true) {
        if (id && !this.entries.get(id)?.root.visible) return false;
        this.selectedId = id || '';
        if (this.labels) {
            this.labels.config.selectedId = this.selectedId;
            for (const entry of this.entries.values()) this.updateEntry(entry, entry.fact);
        }
        if (!id) this.camera.exit();
        else if (updateView && this.camera.saved) this.camera.enter(this.camera.owner, this.camera.mode, id);
        this.paths.update(true); this.feeds?.invalidate(this.viewRef);
        this.owner.emit('entitySelected', { id: this.selectedId, entity: this.getEntity(id) });
        return true;
    }

    getEntity(id) { return plain(this.entries.get(id)?.fact); }
    getEntities() { return [...this.entries.values()].map(entry => plain(entry.fact)); }
    getHistory(id, range = this.tracks.range) {
        const item = this.runtime?.profile.inspectors.find(value => value.id === id);
        const current = this.runtime?.getSessionSnapshot();
        if (!item || !current || !this.snapshot) return [];
        const commands = current.state.inspectionCommands.filter(command => command.generation === current.state.generation);
        return this.runtime.profile.inspectionHistory(item, this.snapshot.operations.seconds, commands, range);
    }

    /** @param {{action?: 'start'|'pause'|'resume'|'return'|'route'|'online'|'offline', entityId?: string, routeId?: string}} [command] */
    async command({ action, entityId, routeId } = {}) {
        if (!this.connected()) throw new Error('工业巡视会话尚未就绪');
        if (!['start', 'pause', 'resume', 'return', 'route', 'online', 'offline'].includes(action)) throw new Error('巡视命令无效');
        const id = entityId || this.selectedId || (this.entries.size === 1 ? this.entries.keys().next().value : '');
        if (!id || !this.entries.has(id)) throw new Error('请明确选择巡视对象');
        return this.runtime.command({ type: 'inspection.command', id, action, ...(routeId ? { routeId } : {}) });
    }

    setTracks(patch = {}) {
        for (const key of ['history', 'future', 'all']) if (typeof patch[key] === 'boolean') this.tracks[key] = patch[key];
        if (['recent', 'mission'].includes(patch.range)) this.tracks.range = patch.range;
        this.paths.update(true);
        return { ...this.tracks };
    }

    matchesCategory(type) {
        return this.options.category === 'all' || this.options.category === 'inspection'
            || this.options.category === type;
    }

    setCategory(category) {
        if (!categories.includes(category)) throw new Error('未知运行显示类别');
        this.options.category = category;
        if (this.labels) this.labels.config.layout.category = category;
        this.changeVisibility(true);
        return this.getStatus();
    }

    getStatus() {
        const labels = this.labels?.getLayoutState();
        const error = this.error || labels?.error || '';
        const loading = this.pending.size > 0 || !!labels && !labels.ready && !error;
        const state = error ? 'error' : !this.connected() ? 'waiting' : loading ? 'loading' : 'ready';
        const waitingReason = error || (!this.connected() ? '等待工业运行会话'
            : this.pending.size ? '等待巡视模型和状态卡资源'
                : labels && !labels.ready ? '等待巡视状态卡字体和布局' : '');
        return { mode: 'industrial', ready: state === 'ready', state, loading, waitingReason,
            error, category: this.options.category, labels: labels || null, selectedId: this.selectedId, entities: this.getEntities(),
            tracks: { ...this.tracks }, view: this.camera.getState(), viewRef: this.viewRef, visibility: this.getVisibilityState(),
            seconds: this.snapshot?.operations.seconds ?? null,
            routes: plain(this.runtime?.profile.inspectionRoutes || []) };
    }

    removeEntry(id) {
        const entry = this.entries.get(id);
        if (!entry) return;
        if (this.camera.entityId === id) this.camera.exit();
        this.labels?.removeLabel(id); entry.root.removeFromParent(); disposeModel(entry.model); this.entries.delete(id);
        this.scene.eventSystem?.invalidateInteractiveCache?.();
    }

    getInteractiveObjects() {
        if (!this.visible() || !this.connected()) return [];
        const labels = (this.labels?.getInteractiveObjects() || []).filter(object => this.entries.get(object.userData.entityId || object.userData.labelId)?.root.visible);
        return [...this.entries.values()].filter(entry => entry.root.visible).map(entry => entry.model).concat(labels);
    }

    acceptHit(hit, ray) {
        if (!this.options.picking.occlusion || !this.options.factoryRef
            || hit.object.userData.isLabel3D && hit.object.material.depthTest === false) return true;
        const ref = this.options.factoryRef;
        const candidates = this.scene.componentManager?.getAll?.() || [];
        const matches = candidates.filter(component => component.name === ref || component.config?.id === ref || component.uuid === ref);
        const factory = (matches.length === 1 ? matches[0] : this.scene.get?.(ref))?.model;
        if (!factory) return false;
        const mask = ray.layers.mask;
        try {
            ray.layers.mask = this.options.picking.occluderLayers.reduce((value, layer) => value | (1 << layer), 0);
            const blocker = ray.intersectObject(factory, true).find(intersection => {
                const material = Array.isArray(intersection.object.material) ? intersection.object.material[intersection.face.materialIndex] : intersection.object.material;
                return material && !material.transparent && !material.alphaTest;
            });
            return !blocker || blocker.distance >= hit.distance - this.options.picking.epsilon;
        } finally { ray.layers.mask = mask; }
    }

    dispose() {
        this.disposed = true; this.generation++;
        this.visibility.dispose();
        this.unsubscribe?.(); this.unregisterFeed?.(); this.camera.dispose();
        this.owner.off('click', this.click);
        this.owner.off('hide', this.hidden);
        for (const id of [...this.entries.keys()]) this.removeEntry(id);
        this.paths.dispose(); this.labels?.onDispose(); this.labels?.removeFromParent(); this.labels?.componentScene.removeFromParent();
        this.releaseCameraLayers?.forEach(release => release());
    }
}
