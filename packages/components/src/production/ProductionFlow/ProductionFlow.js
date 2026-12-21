import { Component } from '@w3d/core';
import { getCameraModeManager } from '../../controls/shared/CameraModeManager.js';
import { createDefaultConfig, methodDefinitions, eventDefinitions } from '../../catalog/defaults/ProductionFlow.js';
import { ProductionPresentation } from './presentation.js';
import { createFlowLayout } from './layout.js';
import { configureProduction as configuration } from './configuration.js';

const owners = new WeakMap();

export class ProductionFlow extends Component {
    static defaultConfig = createDefaultConfig();
    static methodDefinitions = methodDefinitions;
    static eventDefinitions = eventDefinitions;

    onMounted() {
        this.config = configuration(this.config);
        this.active = false;
        this.ready = false;
        this.commandGeneration = 0;
        this.manualControl = () => this.invalidateCommands();
        this.render.controls.addEventListener('start', this.manualControl);
        this.state = { time: 0, index: -1, phase: 'overview', mode: this.config.viewMode, playing: false };
        this.cameraManager = getCameraModeManager(this.scene);
        this.cameraManager.register(this, { mode: 'production', deactivate: () => this.deactivate(), escape: () => this.exit() });
        this.reducedMotion = this.config.respectReducedMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.onUpdate(0);
    }

    resolveModel(ref) {
        if (!ref) return null;
        const manager = this.scene.componentManager;
        const component = this.scene.get(ref) || [...manager.components.values(), ...manager.pendingComponents.values()].find(item => item.uuid === ref || item.config?.id === ref || item.config?.componentId === ref);
        return component?.model || null;
    }

    bindDependencies() {
        const runtime = this.scene.getRuntimeService('industrial');
        const factory = this.resolveModel(this.config.factoryModelRef);
        const vehicle = this.resolveModel(this.config.vehicleModelRef);
        if (runtime !== this.runtime || factory !== this.factoryModel || vehicle !== this.vehicleModel) {
            this.deactivate();
            this.unsubscribe?.();
            this.runtime = runtime;
            this.factoryModel = factory;
            this.vehicleModel = vehicle;
            this.ready = false;
            this.buildFailed = false;
            this.unsubscribe = runtime?.subscribe(snapshot => { this.snapshot = snapshot; }, { frames: true });
        }
        if (this.ready || this.buildFailed) return;
        if (!runtime || !factory || !vehicle) {
            this.waitingReason = !runtime ? '等待工业业务配置和会话' : !factory ? '等待厂区模型组件' : '等待发运车辆模型组件';
            return;
        }
        try {
            const vehicleNode = vehicle.getObjectByName(this.config.dispatch.vehicleNode);
            if (!vehicleNode || !vehicleNode.children.some(child => child.isMesh)) throw new Error(`车辆节点不存在或没有网格: ${this.config.dispatch.vehicleNode}`);
            if (!vehicleNode.children.every(child => child.isMesh && child.geometry && child.material && !Array.isArray(child.material))) throw new Error('发运车辆节点须为独立网格及单材质部件');
            const road = runtime.profile.inspectionRoutes.find(item => item.id === this.config.dispatch.roadRef);
            if (!road || !this.config.dispatch.waypointIndices.every(index => Number.isInteger(index) && road.points[index])) throw new Error('发运道路引用或路径点无效');
            this.layout = createFlowLayout(factory, runtime.profile, this.config.nodeBindings);
            this.ready = true;
            this.error = null;
            this.waitingReason = '';
            this.emit('ready', this.getStatus());
            if (this.config.autoEnter && !this.autoEntered) {
                this.autoEntered = true;
                this.enter().catch(error => this.reportError(error));
            }
        } catch (error) {
            this.buildFailed = true;
            this.reportError(error);
        }
    }

    get render() { return { camera: this.scene.camera.instance, controls: this.scene.controls.instance, renderer: this.scene.renderer.instance }; }

    activate() {
        if (this.active || this.isDisposed) return;
        owners.get(this.scene)?.deactivate();
        // 先让已有相机模式恢复现场，再保存本实例的进入快照。
        this.cameraManager.requestActivate(this);
        const { camera, controls, renderer } = this.render;
        this.savedCamera = {
            position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: controls.target.clone(),
            fov: camera.fov, near: camera.near, enabled: this.scene.controls.baseEnabled !== false,
            damping: controls.enableDamping, autoRotate: controls.autoRotate, exposure: renderer.toneMappingExposure, layers: camera.layers.mask
        };
        owners.set(this.scene, this);
        this.active = true;
        this.componentScene.visible = this.visible !== false;
        this.presentation = new ProductionPresentation(this);
        try {
            this.presentation.onMounted();
            if (this.viewPreferences) Object.assign(this.presentation, this.viewPreferences);
            this.presentation.render(this.snapshot, 0);
            this.presentation.present(true);
            const presentation = this.presentation;
            document.fonts?.ready.then(() => {
                if (this.presentation !== presentation || this.isDisposed) return;
                presentation.refreshLabels();
            });
        } catch (error) {
            this.deactivate();
            this.reportError(error);
            throw error;
        }
    }

    deactivate() {
        this.invalidateCommands();
        this.loopPending = null;
        if (!this.active) return;
        if (this.presentation?.nodes) this.viewPreferences = {
            mode: this.presentation.mode, flags: { ...this.presentation.flags }, display: { ...this.presentation.display },
            selectedLink: this.presentation.selectedLink, selectedCargo: this.presentation.selectedCargo, detailsExpanded: this.presentation.detailsExpanded
        };
        this.presentation?.onDispose();
        this.presentation = null;
        this.active = false;
        this.componentScene.visible = false;
        if (owners.get(this.scene) === this) owners.delete(this.scene);
        this.cameraManager.requestDeactivate(this);
        this.emit('stateChanged', this.getStatus());
    }

    async enter() {
        if (this.config.enabled === false) throw new Error('生产演示组件已停用');
        this.bindDependencies();
        if (!this.ready) throw new Error(this.error || this.waitingReason);
        const token = this.captureCommand();
        this.pendingEnter = token;
        try {
            await token.runtime.command({ type: 'production.enter' });
            if (!this.isCommandCurrent(token) || this.snapshot?.mode !== 'production') return false;
            this.activate();
            if (this.reducedMotion && await this.pause() === false) return false;
            return this.getStatus();
        } finally {
            if (this.pendingEnter === token) this.pendingEnter = null;
        }
    }

    async exit() {
        const pending = this.pendingEnter && this.isCommandCurrent(this.pendingEnter);
        this.invalidateCommands();
        if (owners.get(this.scene) !== this && !pending) return false;
        const token = this.captureCommand();
        await token.runtime.command({ type: 'production.exit' });
        if (!this.isCommandCurrent(token)) return false;
        if (owners.get(this.scene) === this) this.deactivate();
        return this.getStatus();
    }

    async play() {
        if (!this.active && await this.enter() === false) return false;
        const token = this.captureCommand();
        await token.runtime.command({ type: 'production.play' });
        if (!this.isCommandCurrent(token)) return false;
        this.presentation?.render(this.snapshot, 0, true);
        this.presentation?.publish();
        return this.getStatus();
    }

    async pause() {
        if (!this.active) return false;
        const token = this.captureCommand();
        await token.runtime.command({ type: 'production.pause' });
        if (!this.isCommandCurrent(token)) return false;
        this.presentation?.render(this.snapshot, 0, true);
        this.presentation?.publish();
        return this.getStatus();
    }

    setPlaying(value) { return value ? this.play() : this.pause(); }

    async seek(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0 || seconds > this.runtime?.profile.flowDuration) throw new Error('跳转时间超出生产时域');
        if (!this.active && await this.enter() === false) return false;
        const token = this.captureCommand();
        await token.runtime.command({ type: 'production.seek', seconds });
        if (!this.isCommandCurrent(token)) return false;
        this.presentation.mode = 'story';
        this.presentation.clearSelection();
        this.presentation?.render(this.snapshot, 0);
        this.presentation?.present(true);
        return this.getStatus();
    }

    async selectStage(index) {
        this.bindDependencies();
        if (!this.runtime || !Number.isInteger(index) || index < 0 || index >= this.runtime.profile.chapterCount) throw new Error('生产章节不存在');
        return this.seek(this.runtime.profile.chapterStart(index) + 0.2);
    }

    stepStage(direction) {
        this.bindDependencies();
        if (!this.runtime || !Number.isFinite(direction)) throw new Error('业务尚未就绪或章节方向无效');
        return this.selectStage(Math.max(0, Math.min(this.runtime.profile.chapterCount - 1, (this.presentation?.frame().index ?? -1) + Math.sign(direction))));
    }
    setMode(mode) {
        if (!['overview', 'story'].includes(mode)) throw new Error('演示模式不存在');
        if (this.presentation) this.presentation.setMode(mode);
        else { this.viewPreferences = { ...this.viewPreferences, mode }; this.publish({ ...this.state, mode }); }
        return this.getStatus();
    }
    setBranch(id, enabled) {
        if (!Object.hasOwn(this.config.branches, id)) throw new Error('生产支路不存在');
        if (this.presentation) this.presentation.toggleBranch(id, Boolean(enabled));
        else {
            const flags = { ...this.config.branches, ...this.viewPreferences?.flags, [id]: Boolean(enabled) };
            this.viewPreferences = { ...this.viewPreferences, flags };
            this.publish({ ...this.state, flags });
        }
        return this.getStatus();
    }
    setDisplay(key, enabled) {
        if (!Object.hasOwn(this.config.display, key)) throw new Error('显示选项不存在');
        if (this.presentation) this.presentation.setDisplay(key, Boolean(enabled));
        else {
            const display = { ...this.config.display, ...this.viewPreferences?.display, [key]: Boolean(enabled) };
            this.viewPreferences = { ...this.viewPreferences, display };
            this.publish({ ...this.state, display });
        }
        return this.getStatus();
    }
    selectCargo(linkId, slot = null) {
        const link = this.presentation?.links.find(item => item.id === linkId);
        if (!link || slot !== null && (!Number.isInteger(slot) || slot < 0 || slot >= link.cargo.count)) throw new Error('物料或线路不存在');
        this.presentation.selectLink(linkId, slot);
        return this.getStatus();
    }
    followCargo() { this.presentation?.followCargo(); return this.getStatus(); }
    exitFollow() { this.presentation?.stopFollowing(); return this.getStatus(); }
    clearSelection() { this.presentation?.clearSelection(); return this.getStatus(); }
    setDetailsExpanded(expanded) {
        if (this.presentation) this.presentation.setDetailsExpanded(Boolean(expanded));
        else this.viewPreferences = { ...this.viewPreferences, detailsExpanded: Boolean(expanded) };
        return this.getStatus();
    }

    invalidateCommands() { this.commandGeneration = (this.commandGeneration || 0) + 1; }
    captureCommand() {
        return { generation: this.commandGeneration, runtime: this.runtime, sessionId: this.snapshot?.sessionId,
            factory: this.factoryModel, vehicle: this.vehicleModel, cameraVersion: this.cameraManager.activationVersion };
    }
    isCommandCurrent(token) {
        // 命令可在传输期间完成；过期回执不得重新占用替换后的场景或相机。
        return !this.isDisposed && token.generation === this.commandGeneration
            && token.runtime === this.runtime && token.runtime === this.scene.getRuntimeService('industrial')
            && token.sessionId === this.snapshot?.sessionId
            && token.factory === this.resolveModel(this.config.factoryModelRef)
            && token.vehicle === this.resolveModel(this.config.vehicleModelRef)
            && token.cameraVersion === this.cameraManager.activationVersion;
    }

    getStatus() { return JSON.parse(JSON.stringify({ ...this.state, active: this.active, ready: this.ready,
        detailsExpanded: this.presentation?.detailsExpanded ?? this.viewPreferences?.detailsExpanded ?? false,
        duration: this.runtime?.profile.flowDuration, sessionId: this.snapshot?.sessionId, waitingReason: this.waitingReason || '', error: this.error || null })); }
    getCatalog() {
        const profile = this.runtime?.profile;
        const links = this.ready ? (this.presentation?.links || this.layout.links).map(link => ({ id: link.id, from: link.from, to: link.to, kind: link.kind, stage: link.stage, materialId: link.materialId, via: link.via, cargoCount: link.cargo?.count })) : [];
        const stages = profile?.productionStages.map(stage => ({ ...stage, entityRef: stage.entity, processId: profile.entities.find(entity => entity.id === stage.entity)?.processId }));
        return profile ? JSON.parse(JSON.stringify({ stages, nodes: profile.processNodes, links, branches: profile.flowBranches, materials: profile.flowMaterials, linkMaterials: profile.linkMaterials, duration: profile.flowDuration })) : null;
    }

    publish(state) {
        const previous = this.state;
        this.state = state;
        const status = this.getStatus();
        this.emit('stateChanged', status);
        if (previous.index !== state.index || previous.phase !== state.phase) this.emit('stageChange', status);
        if (previous.branch !== state.branch || JSON.stringify(previous.flags) !== JSON.stringify(state.flags)) this.emit('branchChange', status);
        if (JSON.stringify(previous.selection) !== JSON.stringify(state.selection)) this.emit('cargoSelected', status);
        if (previous.playing !== state.playing) this.emit('playbackChange', status);
        if (state.phase === 'complete' && previous.phase !== 'complete') this.emit('finished', status);
    }

    reportError(error) { this.error = error instanceof Error ? error.message : String(error); this.emit('error', { message: this.error }); }
    invalidate() { this.scene.getRuntimeService('render')?.invalidate?.('production'); }

    onUpdate(delta) {
        if (this.config.enabled === false) { this.deactivate(); return; }
        this.bindDependencies();
        if (!this.active) return;
        if (this.snapshot?.mode !== 'production') { this.deactivate(); return; }
        if (this.config.loopOverview && this.presentation.mode === 'overview' && this.presentation.playing && !this.snapshot.production.playing && this.snapshot.production.seconds >= this.runtime.profile.flowDuration && !this.loopPending) {
            const token = this.captureCommand();
            this.loopPending = token;
            token.runtime.command({ type: 'production.play' }).catch(error => {
                if (this.isCommandCurrent(token)) this.reportError(error);
            }).finally(() => { if (this.loopPending === token) this.loopPending = null; });
        }
        this.presentation.render(this.snapshot, delta);
    }

    reload(preserveView = true) {
        const reactivate = this.active;
        this.deactivate();
        if (!preserveView) this.viewPreferences = null;
        this.ready = false;
        this.buildFailed = false;
        this.bindDependencies();
        if (reactivate && this.ready && this.snapshot?.mode === 'production') this.activate();
        return this.getStatus();
    }

    validateConfig(next) {
        const value = { ...this.config, ...next };
        for (const key of ['camera', 'dispatch', 'display', 'branches']) value[key] = { ...this.config[key], ...next[key] };
        value.camera.productShots = { ...this.config.camera.productShots, ...next.camera?.productShots };
        return configuration(value);
    }
    updateConfig(next) { const value = this.validateConfig(next); this.config = value; this.onConfigUpdate(); }
    onConfigUpdate() { this.reducedMotion = this.config.respectReducedMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches; this.reload(false); }
    onDispose() {
        this.deactivate();
        this.render.controls.removeEventListener('start', this.manualControl);
        this.unsubscribe?.();
        this.cameraManager?.unregister(this);
    }
}
