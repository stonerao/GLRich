import * as THREE from 'three';
import { Component } from '@w3d/core';
import { ProcessPresentation } from './presentation.js';
import { processSpaceDefaults, validateProcessView, resolveEntity } from './config.js';
import { getCameraModeManager } from '../../controls/shared/CameraModeManager.js';
import { filterBusinessEntities } from '@w3d/industrial';

export { processSpaceDefaults } from './config.js';

/** 工序空间适配器，不注册公共组件类型；工程保存业务配置，帧状态只保留在此实例。 */
export class ProcessSpace extends Component {
    constructor(scene, config = {}) {
        super(scene, { ...processSpaceDefaults, ...config, palette: { ...processSpaceDefaults.palette, ...config.palette } });
        this.name = config.name || 'processSpace'; this.visible = this.config.visible;
        this.view = { processId: this.config.processId, effect: this.config.effect, metricId: this.config.metricId, selectedId: '', activeLink: null, date: null };
        this.filters = {}; this.facts = { tasks: [], alarms: {}, inspections: [] }; this.factsVersion = 0;
        this.factsReady = false; this.state = 'waiting'; this.error = null; this.entities = []; this.listeners = new Set();
        this.animations = this.config.animations; this.animationSeconds = 0; this.externalTime = null; this.generation = 0;
        this.policy = { dragThreshold: 5, layers: [this.config.renderLayer], priority: hit => hit.object.userData.isLabel3D ? 1 : 0, filterIntersection: () => this.visible && this.presentation?.visible === true };
        this.on('click', event => { this.pick(event).catch(error => this.fail(error)); });
        this.cameraManager = getCameraModeManager(scene);
        this.cameraManager.register(this, { mode: 'process-focus', orbitEnabled: true, restoreOnEscape: true, deactivate: () => this.cameraManager.requestDeactivate(this) });
        scene.scene.add(this); this.bind();
        this.unregisterPicking = scene.eventSystem?.registerInteractiveSource?.(this);
    }

    bind() {
        const runtime = this.scene.getRuntimeService('industrial');
        if (runtime !== this.runtime) {
            this.unsubscribeRuntime?.(); this.runtime = runtime; this.sampleKey = null;
            this.unsubscribeRuntime = runtime?.subscribe(snapshot => { this.snapshot = snapshot; }, { frames: true });
        }
        const components = [...(this.scene.componentManager?.components?.values() || [])];
        const matches = components.filter(component => [component.name, component.config?.id, component.uuid].includes(this.config.factoryRef));
        if (matches.length > 1) throw new Error('厂区模型引用不唯一');
        const component = matches[0];
        if (component?.loadError) throw new Error(component.loadError);
        if (this.factory !== component?.model) { this.factory = component?.model; this.presentation?.applySelection(); }
        this.factoryWaiting = Boolean(this.config.factoryRef && (!this.factory || component?.isLoading));
    }

    getContext() {
        const current = this.runtime?.getSessionSnapshot();
        if (!current) return null;
        if (!this.isFactsCurrent(current)) this.factsReady = false;
        const { state, serverNowMs } = current, timeZone = this.runtime.config.businessTimeZone;
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date(serverNowMs));
        return { processId: this.view.processId, scenario: state.businessScenario, date: this.view.date || state.businessDate, today, timeZone, nowMs: serverNowMs, ...(this.factsReady ? this.facts : { tasks: [], alarms: {}, inspections: [] }), sessionId: state.sessionId, version: current.version };
    }

    update(monotonicMs = this.scene.getFrameTime()) {
        if (this.isDisposed) return;
        try {
            this.bind();
            if (this.lastFrame !== undefined && this.externalTime === null && this.animations && this.visible) this.animationSeconds += Math.max(0, monotonicMs - this.lastFrame) / 1000;
            this.lastFrame = monotonicMs;
            if (!this.runtime || !this.snapshot) { this.state = 'waiting'; this.waitingReason = '等待工业会话'; return; }
            if (!this.view.processId) { this.state = 'waiting'; this.waitingReason = '等待选择工序'; return; }
            const context = this.getContext();
            if (!context) return;
            const key = this.dataKey(context);
            if (this.sampleKey !== key) { this.sampleKey = key; this.refresh(context); }
            if (this.presentation) {
                this.presentation.visible = this.visible && this.snapshot.mode !== 'production' && this.state !== 'error' && (this.factsReady || this.runtime.mode === 'sandbox');
                if (this.presentation.visible) this.presentation.update(this.animationSeconds);
                if (this.state !== 'loading' && this.state !== 'error') {
                    const labels = this.presentation.labels.getLayoutState();
                    if (labels.error) this.fail(new Error(labels.error));
                    else {
                        const previous = this.state;
                        this.state = this.factoryWaiting || !labels.ready || !this.factsReady && this.runtime.mode !== 'sandbox' ? 'waiting' : 'ready';
                        this.waitingReason = this.factoryWaiting ? '等待厂区模型绑定' : !labels.ready ? '等待业务标签字体' : !this.factsReady && this.runtime.mode !== 'sandbox' ? '等待业务事实' : '';
                        if (this.state !== previous) this.publish('readyChanged');
                    }
                }
            }
        } catch (error) { this.fail(error); }
    }

    refresh(context = this.getContext()) {
        if (!context) return Promise.resolve(this.getStatus());
        const process = validateProcessView(this.runtime.profile, this.view);
        this.sampleKey = this.dataKey(context);
        const workspace = this.runtime.profile.sampleBusinessWorkspace(context);
        this.historical = workspace.historical;
        this.entities = workspace.entities;
        const visible = filterBusinessEntities(this.entities, process, { ...this.filters, feature: this.view.feature });
        const generation = ++this.generation;
        this.state = 'loading'; this.error = null;
        const next = new ProcessPresentation(this, visible, process, this.view);
        this.pendingPresentation?.dispose(); this.pendingPresentation = next;
        this.ready = next.mount().then(() => {
            const current = this.runtime?.getSessionSnapshot();
            if (this.isDisposed || generation !== this.generation || current?.state.sessionId !== context.sessionId || current?.version !== context.version) { next.dispose(); return this.getStatus(); }
            this.presentation?.dispose(); this.presentation = next; this.pendingPresentation = null; this.add(next);
            next.visible = this.visible && this.snapshot?.mode !== 'production' && (this.factsReady || this.runtime.mode === 'sandbox');
            this.state = next.labels.getLayoutState().ready && !this.factoryWaiting && (this.factsReady || this.runtime.mode === 'sandbox') ? 'ready' : 'waiting';
            this.waitingReason = this.factoryWaiting ? '等待厂区模型绑定' : !next.labels.getLayoutState().ready ? '等待业务标签字体' : !this.factsReady && this.runtime.mode !== 'sandbox' ? '等待业务事实' : '';
            this.invalidate(); this.publish('viewChanged'); return this.getStatus();
        }).catch(error => { next.dispose(); if (generation === this.generation && !this.isDisposed) this.fail(error); return this.getStatus(); });
        return this.ready;
    }

    dataKey(context) { return JSON.stringify([context.sessionId, context.version, context.date, context.today, context.scenario, this.factsReady, this.factsVersion, this.view.processId, this.view.effect, this.view.feature, this.view.metricId, this.view.activeLink, this.filters, this.runtime.config.configVersion]); }

    async setView(patch) {
        this.bind();
        if (!this.runtime) throw new Error('工业会话尚未就绪');
        const next = { ...this.view, ...patch };
        if (patch.feature) {
            const process = this.runtime.profile.config.processes.find(row => row.ref === next.processId);
            const feature = process?.source?.features?.find(row => row.id === patch.feature);
            if (!feature) throw new Error(`工序功能不存在: ${patch.feature}`);
            if (patch.effect === undefined) next.effect = feature.effect;
        }
        if (patch.processId && patch.processId !== this.view.processId) { if (patch.selectedId === undefined) next.selectedId = ''; if (patch.activeLink === undefined) next.activeLink = null; }
        validateProcessView(this.runtime.profile, next);
        this.view = next; this.sampleKey = null;
        await this.refresh(); if (this.state === 'error') throw new Error(this.error); return this.getStatus();
    }

    async setBusinessState(state) {
        const current = this.runtime?.getSessionSnapshot();
        if (!current || state.sessionId !== undefined && state.sessionId !== current.state.sessionId || state.version !== undefined && state.version !== current.version) return false;
        const identity = { sessionId: state.sessionId ?? current.state.sessionId, version: state.version ?? current.version };
        const facts = { tasks: globalThis.structuredClone(state.tasks || []), alarms: globalThis.structuredClone(state.alarms || {}), inspections: globalThis.structuredClone(state.inspections || []) };
        const signature = JSON.stringify([identity, facts]);
        if (this.factsReady && signature === this.factsSignature) return this.getStatus();
        this.facts = facts; this.factsIdentity = identity; this.factsSignature = signature;
        this.factsReady = true; this.factsVersion++; this.sampleKey = null;
        if (this.view.processId) await this.refresh(); return this.getStatus();
    }

    isFactsCurrent(current = this.runtime?.getSessionSnapshot()) { return Boolean(this.factsReady && current && this.factsIdentity?.sessionId === current.state.sessionId && this.factsIdentity?.version === current.version); }
    clearBusinessState() {
        this.facts = { tasks: [], alarms: {}, inspections: [] }; this.factsReady = false; this.factsIdentity = null; this.factsSignature = null; this.factsVersion++; this.generation++; this.sampleKey = null;
        this.pendingPresentation?.dispose(); this.pendingPresentation = null;
        if (this.runtime?.mode !== 'sandbox') { if (this.presentation) this.presentation.visible = false; this.state = 'waiting'; this.waitingReason = '等待业务事实'; }
        this.publish('factsChanged'); this.invalidate(); return this.getStatus();
    }

    async setFilters(filters = {}) { this.filters = globalThis.structuredClone(filters); this.sampleKey = null; if (this.view.processId) await this.refresh(); return this.getStatus(); }
    getEntities() { return globalThis.structuredClone(this.entities.map(entity => this.isFactsCurrent() || this.runtime?.mode === 'sandbox' ? entity : { ...entity, taskCount: null, overdueCount: null, inspectionState: null })); }
    getFeatures() { return globalThis.structuredClone(this.runtime?.profile.config.processes.find(row => row.ref === this.view.processId)?.source?.features || []); }
    getCheckpoints() { return (this.presentation?.inspectionRoute || []).map((position, index) => ({ routeRef: this.presentation.routeRef, index, entityId: this.presentation.checkpointEntityRefs[index] || null, position: [...position] })); }
    focusCheckpoint(index) { const checkpoint = this.getCheckpoints().find(row => row.index === index); if (!checkpoint) throw new Error('巡览检查点不存在'); this.focusPoint(checkpoint.position); this.publish('checkpoint'); return this.getStatus(); }
    getEntity(ref) { const entity = resolveEntity(this.getEntities(), ref); return entity || null; }

    async selectEntity(ref = '') {
        const entity = resolveEntity(this.entities, ref);
        if (ref && !entity) throw new Error(`当前工序没有此实体: ${ref}`);
        if (entity && !entity.position) throw new Error(`实体缺少空间坐标: ${entity.id}`);
        this.view.selectedId = entity?.id || '';
        if (entity && !this.presentation?.entities.some(row => row.id === entity.id)) {
            await this.setFilters({});
        }
        await this.presentation?.select(this.view.selectedId); this.invalidate(); this.publish('select'); return this.getStatus();
    }

    focusEntity(ref) {
        const entity = resolveEntity(this.entities, ref);
        if (!entity?.position) throw new Error(`实体没有可用空间坐标: ${ref}`);
        this.focusPoint(entity.position, entity.size); this.publish('focus'); return this.getStatus();
    }

    focusPoint(position, size = [70, 70]) {
        const [x, y, z] = position, distance = Math.max(100, Math.max(...size) * 1.7);
        const camera = this.scene.camera.instance, controls = this.scene.controls?.instance;
        this.cameraManager.requestActivate(this);
        camera.position.set(x - distance * 0.65, y + distance * 0.75, z + distance);
        camera.fov = 45; camera.updateProjectionMatrix();
        const target = new THREE.Vector3(x, y * 0.4, z); controls?.target.copy(target); camera.lookAt(target); controls?.update(); this.invalidate();
    }

    setAnimations(enabled) { this.animations = Boolean(enabled); this.publish('animationsChanged'); return this.getStatus(); }
    setAnimationTime(seconds) {
        if (seconds !== null && (!Number.isFinite(seconds) || seconds < 0)) throw new Error('装饰时间必须为非负秒数或 null');
        this.externalTime = seconds; if (seconds !== null) this.animationSeconds = seconds;
        this.presentation?.update(this.animationSeconds); this.invalidate(); return this.getStatus();
    }
    setLabels(visible) { this.config.labels = Boolean(visible); this.presentation?.update(this.animationSeconds); this.invalidate(); return this.getStatus(); }
    async expandArea(area) {
        await this.presentation?.labels.expandArea(area);
        const members = this.presentation?.entities.filter(entity => entity.area === area) || [];
        if (members.length) this.focusPoint(members.reduce((sum, entity) => sum.map((value, index) => value + entity.position[index] / members.length), [0, 0, 0]), [120, 120]);
        this.presentation?.bindPicking(); this.publish('expand'); this.invalidate(); return this.getStatus();
    }
    async resetLabels() { this.view.selectedId = ''; await this.presentation?.labels.resetLayout(); await this.presentation?.select(''); this.publish('reset'); this.invalidate(); return this.getStatus(); }
    show() { this.visible = true; if (this.presentation) this.presentation.visible = this.snapshot?.mode !== 'production' && this.state !== 'error' && (this.factsReady || this.runtime.mode === 'sandbox'); this.invalidate(); return true; }
    hide() { this.visible = false; if (this.presentation) this.presentation.visible = false; if (this.cameraManager.activeComponent === this) this.cameraManager.requestExit('process-hide'); this.invalidate(); return false; }
    getInteractiveObjects() { return this.visible && this.presentation?.visible ? this.presentation.getInteractiveObjects() : []; }
    getPickingPolicy() { return this.policy; }
    async pick(event) {
        const data = event.object.userData;
        if (data.checkpointIndex !== undefined) {
            this.focusPoint(this.presentation.inspectionRoute[data.checkpointIndex]); this.publish('checkpoint');
        } else if (data.clusterArea) await this.expandArea(data.clusterArea);
        else { const id = data.entityIds?.[event.instanceId] || data.entityId; if (id) await this.selectEntity(id); }
    }
    getStatus() {
        const labels = this.presentation?.labels.getLayoutState();
        const factsReady = this.isFactsCurrent(), waitingFacts = !factsReady && this.runtime?.mode !== 'sandbox';
        return { state: waitingFacts && this.state === 'ready' ? 'waiting' : this.state, ready: this.state === 'ready' && labels?.ready === true && !waitingFacts, error: this.error, waitingReason: waitingFacts ? '等待业务事实' : this.waitingReason || '', visible: this.visible, ...globalThis.structuredClone(this.view), selected: this.getEntity(this.view.selectedId), filters: globalThis.structuredClone(this.filters), historical: this.historical || false, factsReady, factsIdentity: this.factsIdentity || null, animations: this.animations, animationSeconds: this.animationSeconds, clockMode: this.externalTime === null ? 'internal' : 'external', entities: this.entities.length, spatialEntities: this.presentation?.entities.length || 0, labels, factoryRef: this.config.factoryRef, missingModelNodes: this.entities.flatMap(entity => (entity.meshNames || []).filter(name => this.factory && !this.factory.getObjectByName(name))) };
    }
    subscribe(listener) { this.listeners.add(listener); listener(this.getStatus()); return () => this.listeners.delete(listener); }
    publish(event) { const status = this.getStatus(); this.emit(event, status); this.listeners.forEach(listener => listener(status)); }
    invalidate() { this.scene.eventSystem?.invalidateInteractiveCache?.(); this.scene.getRuntimeService('render')?.invalidate('process-space'); }
    fail(error) { this.state = 'error'; this.error = error.message; if (this.presentation) this.presentation.visible = false; this.publish('error'); }
    dispose() {
        if (this.isDisposed) return;
        this.isDisposed = true; this.state = 'disposed'; this.generation++; this.unsubscribeRuntime?.();
        this.pendingPresentation?.dispose(); this.presentation?.dispose(); this.listeners.clear();
        this.cameraManager.unregister(this);
        this.unregisterPicking?.();
        this.removeFromParent(); this.componentScene.removeFromParent(); this.eventEmitter.removeAllListeners(); this.invalidate();
    }
}

export function installProcessSpace(scene, config = {}) {
    if (config.enabled === false) { scene.removeRuntimeService('processSpace'); return null; }
    return scene.setRuntimeService('processSpace', new ProcessSpace(scene, config));
}
