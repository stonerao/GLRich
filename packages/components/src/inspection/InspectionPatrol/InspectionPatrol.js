import { defaultConfig, methodDefinitions, eventDefinitions, DEFAULT_VIDEO_CONFIG, DEFAULT_INSPECTION_CONFIG, DEFAULT_MODEL_ANIMATION_CONFIG, DEFAULT_INDUSTRIAL_CONFIG } from '../../catalog/defaults/InspectionPatrol.js';
import { createMetadata } from '../../catalog/descriptors/InspectionPatrol.js';
import * as THREE from 'three';
import { TrajectoryMove } from '../../animation/TrajectoryMove/index.js';
import { PatrolRuntime } from './runtime.js';
import { droneModel, robotModel } from './source/models.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toFiniteNumber = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
};

const normalizeEntityType = (value) => {
    const type = String(value || 'robot').trim().toLowerCase();
    return ['drone', 'uav', '无人机'].includes(type) ? 'drone' : 'robot';
};

const toPlainPosition = (position) => ({
    x: toFiniteNumber(position?.x),
    y: toFiniteNumber(position?.y),
    z: toFiniteNumber(position?.z)
});

export class InspectionPatrol extends TrajectoryMove {
    static defaultConfig = defaultConfig;

    static methodDefinitions = methodDefinitions;

    static eventDefinitions = eventDefinitions;

    onCreate() {
        super.onCreate();
        this._normalizePatrolConfig();
        this.isPaused = false;
        this.isInspecting = false;
        this.currentInspectionPoint = null;
        this.inspectionPointStates = [];
        this.visitedInspectionIds = new Set();
        /** @type {ReturnType<typeof globalThis.setTimeout> | null} */
        this.inspectionTimer = null;
        this.patrolCycle = 0;
        this.animationMixer = null;
        this.modelAction = null;
        this._reconfiguring = false;
    }

    async onMounted() {
        this._normalizePatrolConfig();
        if (this.config.industrial.enabled) {
            const runtime = this._industrial = new PatrolRuntime(this);
            await runtime.mount();
            if (this._industrial !== runtime || runtime.disposed) return;
            this.emit('loaded', this.getStatus());
            return;
        }
        const autoStart = this.config.autoStart !== false;
        this.config.autoStart = false;
        await super.onMounted();
        this.config.autoStart = autoStart;
        this._rebuildInspectionPoints();

        if (this.config.video.enabled && this.config.video.openOnStart) {
            this.openVideo();
        }
        if (autoStart) {
            this.start({ reset: false });
        }
    }

    async loadModel(url) {
        const loader = this.scene.loaderManager?.getModelLoader();
        if (loader) {
            const gltf = await loader.load(url);
            this.assetRoot = gltf.scene;
            this.applyModelScaleAndFit(); this.moverGroup.add(this.assetRoot);
            this._startModelAnimation(gltf.animations || []); this.emit('loaded');
            return;
        }
        await new Promise((resolve, reject) => {
            this.gltfLoader.load(
                url,
                (gltf) => {
                    this.assetRoot = gltf.scene || null;
                    if (this.assetRoot) {
                        this.applyModelScaleAndFit();
                        this.moverGroup.add(this.assetRoot);
                        this._startModelAnimation(gltf.animations || []);
                    }
                    this.emit('loaded');
                    resolve();
                },
                undefined,
                (error) => {
                    console.error('InspectionPatrol: 模型加载失败', error);
                    this.emit('loadError', error);
                    reject(error);
                }
            );
        });
    }

    start(options = {}) {
        if (this.config.industrial.enabled && !this._disposingPatrol) return this.runCommand({ action: 'start', ...options });
        this._clearInspectionTimer();
        this.isInspecting = false;
        this.currentInspectionPoint = null;
        this.isPaused = false;
        if (options.reset !== false) {
            this.currentDistance = 0;
            this.patrolCycle = 0;
            this.visitedInspectionIds.clear();
            this._resetInspectionMarkers();
            this.updateMoverAt(0);
        }
        super.play();
        this.emit('patrolStart', this.getStatus());
        if (this.config.video.enabled && this.config.video.openOnStart) this.openVideo();
        return true;
    }

    play(options = {}) {
        if (this.config.industrial.enabled && !this._disposingPatrol) return this.runCommand({ action: 'resume', ...options });
        if (this.isInspecting) return false;
        this.isPaused = false;
        super.play();
        this.emit('patrolResume', { ...this.getStatus(), ...options });
        return true;
    }

    pause() {
        if (this.config.industrial.enabled && !this._disposingPatrol) return this.runCommand({ action: 'pause' });
        if (!this.isPlaying || this.isInspecting) return false;
        this.isPlaying = false;
        this.isPaused = true;
        this.emit('pause');
        this.emit('patrolPause', this.getStatus());
        return true;
    }

    resume(options = {}) {
        return this.play(options);
    }

    stop() {
        if (this.config.industrial.enabled && !this._disposingPatrol) return this.runCommand({ action: 'pause' });
        this._clearInspectionTimer();
        this.isInspecting = false;
        this.currentInspectionPoint = null;
        this.isPaused = false;
        this.visitedInspectionIds?.clear?.();
        super.stop();
        this.updateMoverAt(0);
        this._resetInspectionMarkers();
        this.emit('patrolStop', this.getStatus());
        return true;
    }

    onHiddenUpdate() {
        const runtime = this._industrial;
        if (!this.config.industrial.enabled || !runtime || runtime.disposed) return;
        runtime.bindRuntime();
        runtime.bindFeeds();
    }

    onUpdate(deltaTime) {
        if (this.config.industrial.enabled) { this._industrial?.update(deltaTime); return; }
        const animateModel = this.isPlaying
            || (this.isInspecting && this.config.modelAnimation.pauseDuringInspection === false);
        if (animateModel) this.animationMixer?.update?.(deltaTime);
        if (this.isPaused || this.isInspecting || !this.isPlaying) return;

        const previousDistance = this.currentDistance;
        const previousProgress = this._getProgress();
        super.onUpdate(deltaTime);
        const currentProgress = this._getProgress();
        const looped = this.config.loop && this.currentDistance < previousDistance;

        if (looped) {
            this.patrolCycle += 1;
            this.visitedInspectionIds.clear();
            this._resetInspectionMarkers();
        }

        const inspectionPoint = this._findCrossedInspectionPoint(previousProgress, currentProgress, looped);
        if (inspectionPoint) this._beginInspection(inspectionPoint);
    }

    openVideo(overrides = {}) {
        if (this.config.industrial.enabled) return this._industrial?.viewRef || false;
        const video = { ...this.config.video, ...(overrides.video || {}) };
        if ((!video.enabled && overrides.force !== true) || !video.url) return false;
        const point = overrides.point || this.currentInspectionPoint;
        this.emit('videoOpen', {
            entityType: this.config.entityType,
            title: video.title || `${this._getEntityLabel()}实时视频`,
            video,
            point: point ? this._toPlainInspectionPoint(point) : null,
            status: overrides.status || (this.isInspecting ? '检测中' : '巡检中')
        });
        return true;
    }

    closeVideo() {
        this.emit('videoClose', { entityType: this.config.entityType });
        return true;
    }

    runInspection(pointId) {
        if (this.config.industrial.enabled) throw new Error('工业巡视检测由共享会话规则决定');
        const normalizedId = String(pointId ?? '').trim();
        const point = this.inspectionPointStates.find((item) => item.id === normalizedId);
        if (!point) return false;
        this.currentDistance = point.progress * this.totalDistance;
        this.updateMoverAt(point.progress);
        this._beginInspection(point, { manual: true });
        return true;
    }

    updateInspectionPoints(points = []) {
        if (this.config.industrial.enabled) throw new Error('工业巡视路线来自项目业务配置');
        this.config.inspectionPoints = Array.isArray(points) ? points : [];
        this._rebuildInspectionPoints();
        return this.inspectionPointStates.map((point) => this._toPlainInspectionPoint(point));
    }

    async updateData(data, options = {}) {
        if (options.field === 'inspectionPoints') {
            return this.updateInspectionPoints(data);
        }
        return super.updateData(data, options);
    }

    async updateConfig(newConfig = {}) {
        const mergedConfig = { ...newConfig };
        ['video', 'inspection', 'modelAnimation', 'industrial'].forEach((key) => {
            if (!newConfig[key] || typeof newConfig[key] !== 'object') return;
            mergedConfig[key] = { ...(this.config[key] || {}), ...newConfig[key] };
        });
        if (newConfig.industrial) for (const key of ['tracks', 'picking', 'sensorNodes']) {
            mergedConfig.industrial[key] = { ...this.config.industrial[key], ...newConfig.industrial[key] };
        }
        if (this.config.industrial.enabled || mergedConfig.industrial?.enabled) {
            this.onDispose();
            Object.assign(this.config, mergedConfig);
            this.moverGroup = new THREE.Group(); this.componentScene.add(this.moverGroup);
            await this.onMounted();
            return;
        }
        const changedKeys = Object.keys(newConfig);
        const runtimeOnlyChange = changedKeys.length > 0
            && changedKeys.every((key) => ['video', 'inspection', 'inspectionPoints', 'id', 'name'].includes(key));
        if (runtimeOnlyChange) {
            Object.assign(this.config, mergedConfig);
            this._normalizePatrolConfig();
            if (newConfig.inspection || newConfig.inspectionPoints) this._rebuildInspectionPoints();
            if (newConfig.video) {
                if (this.config.video.enabled && this.config.video.url) this.openVideo({ force: true });
                else this.closeVideo();
            }
            return;
        }
        this._reconfiguring = true;
        try {
            await super.updateConfig(mergedConfig);
        } finally {
            this._reconfiguring = false;
        }
    }

    getStatus() {
        if (this.config.industrial.enabled) return this._industrial?.getStatus() || {
            mode: 'industrial', state: 'waiting', ready: false, loading: false,
            error: '', waitingReason: '工业巡视组件尚未挂载', entities: []
        };
        return {
            entityType: this.config.entityType,
            isPlaying: !!this.isPlaying,
            isPaused: !!this.isPaused,
            isInspecting: !!this.isInspecting,
            progress: this._getProgress(),
            currentInspectionPoint: this.currentInspectionPoint
                ? this._toPlainInspectionPoint(this.currentInspectionPoint)
                : null,
            patrolCycle: this.patrolCycle,
            inspectionPointCount: this.inspectionPointStates.length
        };
    }

    clearAsset() {
        this.animationMixer?.stopAllAction?.();
        if (this.animationMixer && this.assetRoot) {
            this.animationMixer.uncacheRoot?.(this.assetRoot);
        }
        this.animationMixer = null;
        this.modelAction = null;
        super.clearAsset();
    }

    onDispose() {
        this._disposingPatrol = true;
        this._industrial?.dispose(); this._industrial = null;
        this._clearInspectionTimer();
        this._disposeInspectionMarkers();
        if (!this._reconfiguring) this.closeVideo();
        super.onDispose();
        this._disposingPatrol = false;
    }

    _normalizePatrolConfig() {
        const industrial = this.config.industrial || {};
        this.config.industrial = { ...DEFAULT_INDUSTRIAL_CONFIG, ...industrial,
            types: [...(industrial.types || DEFAULT_INDUSTRIAL_CONFIG.types)],
            entityIds: [...(industrial.entityIds || [])],
            tracks: { ...DEFAULT_INDUSTRIAL_CONFIG.tracks, ...industrial.tracks },
            picking: { ...DEFAULT_INDUSTRIAL_CONFIG.picking, ...industrial.picking },
            sensorNodes: { ...DEFAULT_INDUSTRIAL_CONFIG.sensorNodes, ...industrial.sensorNodes } };
        this.config.entityType = normalizeEntityType(this.config.entityType);
        this.config.video = { ...DEFAULT_VIDEO_CONFIG, ...(this.config.video || {}) };
        this.config.inspection = { ...DEFAULT_INSPECTION_CONFIG, ...(this.config.inspection || {}) };
        this.config.modelAnimation = {
            ...DEFAULT_MODEL_ANIMATION_CONFIG,
            ...(this.config.modelAnimation || {})
        };
        this.config.inspectionPoints = Array.isArray(this.config.inspectionPoints)
            ? this.config.inspectionPoints
            : [];
    }

    _startModelAnimation(clips) {
        if (!this.assetRoot || this.config.modelAnimation.enabled === false || !clips.length) return;
        const animationConfig = this.config.modelAnimation;
        const clipName = String(animationConfig.clipName || '').trim();
        const clipIndex = clamp(Math.floor(toFiniteNumber(animationConfig.clipIndex, 0)), 0, clips.length - 1);
        const clip = (clipName && clips.find((item) => item.name === clipName)) || clips[clipIndex];
        if (!clip) return;

        this.animationMixer = new THREE.AnimationMixer(this.assetRoot);
        this.modelAction = this.animationMixer.clipAction(clip);
        this.modelAction.setEffectiveTimeScale(Math.max(0.01, toFiniteNumber(animationConfig.timeScale, 1)));
        this.modelAction.play();
    }

    _getProgress() {
        if (!this.totalDistance) return 0;
        return clamp(this.currentDistance / this.totalDistance, 0, 1);
    }

    _rebuildInspectionPoints() {
        this._disposeInspectionMarkers();
        this.visitedInspectionIds.clear();
        this.inspectionPointStates = [];
        if (!this.curve || this.config.inspection.enabled === false) return;

        const routePoints = this.normalizePoints(this.config.points);
        const configured = this.config.inspectionPoints;
        const source = configured.length
            ? configured
            : (this.config.inspection.autoFromRoutePoints
                ? routePoints.slice(1).map((position, index) => ({
                    id: `route-point-${index + 1}`,
                    name: `检测点 ${index + 1}`,
                    pathIndex: index + 1,
                    position
                }))
                : []);

        this.inspectionPointStates = source
            .map((item, index) => this._normalizeInspectionPoint(item, index, routePoints))
            .filter(Boolean)
            .sort((a, b) => a.progress - b.progress);
        this._createInspectionMarkers();
    }

    _normalizeInspectionPoint(item, index, routePoints) {
        const source = item && typeof item === 'object' ? item : { pathIndex: item };
        if (source.enabled === false) return null;
        const rawPathIndex = Math.floor(toFiniteNumber(source.pathIndex, -1));
        const pathIndex = rawPathIndex >= 0 && rawPathIndex < routePoints.length ? rawPathIndex : -1;
        const explicitPosition = this.normalizePoints([source.position || source])[0];
        let progress = Number(source.progress);
        let position = explicitPosition || (pathIndex >= 0 ? routePoints[pathIndex]?.clone?.() : null);

        if (Number.isFinite(progress)) {
            progress = clamp(progress, 0, 1);
            position = this.curve.getPointAt(progress);
        } else if (position) {
            progress = this._findNearestCurveProgress(position);
        } else {
            return null;
        }

        return {
            id: String(source.id || `inspection-${index + 1}`),
            name: String(source.name || `检测点 ${index + 1}`),
            pathIndex,
            progress,
            position: position.clone(),
            dwellMs: Math.max(0, toFiniteNumber(source.dwellMs, this.config.inspection.dwellMs)),
            detectionType: String(source.detectionType || '环境检测'),
            mockResult: source.mockResult ?? { status: 'normal', message: '检测正常' },
            continueAfterInspection: source.autoResume !== false,
            marker: null
        };
    }

    _findNearestCurveProgress(target) {
        let nearestProgress = 0;
        let nearestDistance = Number.POSITIVE_INFINITY;
        const candidate = new THREE.Vector3();
        for (let index = 0; index <= 240; index += 1) {
            const progress = index / 240;
            this.curve.getPointAt(progress, candidate);
            const distance = candidate.distanceToSquared(target);
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestProgress = progress;
            }
        }
        return nearestProgress;
    }

    _findCrossedInspectionPoint(previousProgress, currentProgress, looped) {
        const epsilon = 1e-5;
        return this.inspectionPointStates.find((point) => {
            if (this.visitedInspectionIds.has(point.id)) return false;
            if (looped) {
                return point.progress > previousProgress + epsilon
                    || point.progress <= currentProgress + epsilon;
            }
            return point.progress > previousProgress + epsilon
                && point.progress <= currentProgress + epsilon;
        }) || null;
    }

    _beginInspection(point, options = {}) {
        if (!point || this.isInspecting) return;
        this._clearInspectionTimer();
        this.currentDistance = point.progress * this.totalDistance;
        this.updateMoverAt(point.progress);
        this.isPlaying = false;
        this.isPaused = false;
        this.isInspecting = true;
        this.currentInspectionPoint = point;
        this.visitedInspectionIds.add(point.id);
        this._setInspectionMarkerState(point, 'active');

        const payload = {
            entityType: this.config.entityType,
            point: this._toPlainInspectionPoint(point),
            manual: options.manual === true,
            startedAt: new Date().toISOString()
        };
        this.emit('inspectionStart', payload);

        const complete = () => this._completeInspection(point, payload);
        if (point.dwellMs <= 0) {
            complete();
            return;
        }
        this.inspectionTimer = setTimeout(complete, point.dwellMs);
    }

    _completeInspection(point, startPayload) {
        if (!this.isInspecting || this.currentInspectionPoint?.id !== point.id) return;
        this.inspectionTimer = null;
        this.isInspecting = false;
        this.currentInspectionPoint = null;
        this._setInspectionMarkerState(point, 'complete');
        this.emit('inspectionComplete', {
            ...startPayload,
            completedAt: new Date().toISOString(),
            result: point.mockResult
        });

        const canContinue = this.config.inspection.autoResume !== false
            && point.continueAfterInspection
            && (this.config.loop || point.progress < 1 - 1e-5);
        if (canContinue) {
            this.play({
                reason: 'inspection-complete',
                point: this._toPlainInspectionPoint(point),
                result: point.mockResult
            });
        }
    }

    _clearInspectionTimer() {
        if (!this.inspectionTimer) return;
        clearTimeout(this.inspectionTimer);
        this.inspectionTimer = null;
    }

    _createInspectionMarkers() {
        if (this.config.inspection.showMarkers === false) return;
        const size = Math.max(0.05, toFiniteNumber(this.config.inspection.markerSize, 0.55));
        const offset = this.getScaleVector(this.config.position, 0);
        this.inspectionPointStates.forEach((point) => {
            const geometry = new THREE.RingGeometry(size * 0.58, size, 28);
            const material = new THREE.MeshBasicMaterial({
                color: '#38bdf8',
                transparent: true,
                opacity: 0.9,
                side: THREE.DoubleSide,
                depthTest: false
            });
            const marker = new THREE.Mesh(geometry, material);
            marker.name = `inspection_marker_${point.id}`;
            marker.position.copy(point.position).add(offset);
            marker.rotation.x = -Math.PI / 2;
            marker.renderOrder = 30;
            marker.userData.inspectionPointId = point.id;
            this.componentScene.add(marker);
            point.marker = marker;
        });
    }

    _setInspectionMarkerState(point, state) {
        if (!point?.marker?.material) return;
        const colors = { pending: '#38bdf8', active: '#f59e0b', complete: '#22c55e' };
        point.marker.material.color.set(colors[state] || colors.pending);
        point.marker.scale.setScalar(state === 'active' ? 1.35 : 1);
    }

    _resetInspectionMarkers() {
        this.inspectionPointStates?.forEach((point) => this._setInspectionMarkerState(point, 'pending'));
    }

    _disposeInspectionMarkers() {
        this.inspectionPointStates?.forEach((point) => {
            const marker = point.marker;
            if (!marker) return;
            if (marker.parent) marker.parent.remove(marker);
            marker.geometry?.dispose?.();
            marker.material?.dispose?.();
            point.marker = null;
        });
    }

    _toPlainInspectionPoint(point) {
        return {
            id: point.id,
            name: point.name,
            pathIndex: point.pathIndex,
            progress: point.progress,
            position: toPlainPosition(point.position),
            dwellMs: point.dwellMs,
            detectionType: point.detectionType,
            mockResult: point.mockResult
        };
    }

    _getEntityLabel() {
        return this.config.entityType === 'drone' ? '无人机巡视' : '机器人巡检';
    }

    async loadAsset() {
        if (this.config.assetType !== 'procedural') return super.loadAsset();
        if (this.config.proceduralPreset !== 'alumina') throw new Error('未知巡视程序模型预设');
        this.clearAsset();
        this.assetRoot = this.config.entityType === 'drone' ? droneModel('#64dce8') : robotModel('#64dce8');
        this.assetRoot.scale.setScalar(Number(this.config.modelScale) || 1);
        this.moverGroup.add(this.assetRoot);
    }

    getEntities() { return this._industrial?.getEntities() || []; }
    /** @param {string[] | null} ids @param {{owner?: string}} [options] */
    setVisibleEntities(ids, options = {}) { return this._industrial?.setVisibleEntities(ids, options) || false; }
    /** @param {string} ref @param {boolean} visible @param {{owner?: string}} [options] */
    setEntityVisible(ref, visible, options = {}) { return this._industrial?.setEntityVisible(ref, visible, options) || false; }
    getVisibilityState() { return this._industrial?.getVisibilityState() || null; }
    /** @param {string} owner */
    restoreVisibility(owner) { return this._industrial?.restoreVisibility(owner) || false; }
    setCategory(category) { return this._industrial?.setCategory(category) || false; }
    getAllEntities() { return this.getEntities(); }
    getEntity(id) { return this._industrial?.getEntity(id) || null; }
    getSelectedEntity() { return this.getEntity(this._industrial?.selectedId); }
    selectEntity(id) { return this._industrial?.select(id) || false; }
    clearSelection() { return this.selectEntity(null); }
    runCommand(command) {
        if (!this._industrial) return Promise.reject(new Error('工业巡视会话尚未就绪'));
        return this._industrial.command(command);
    }
    returnHome(entityId) { return this.runCommand({ action: 'return', entityId }); }
    setRoute(routeId, entityId) { return this.runCommand({ action: 'route', routeId, entityId }); }
    setOnline(online, entityId) { return this.runCommand({ action: online ? 'online' : 'offline', entityId }); }
    getHistory(entityId, range) { return this._industrial?.getHistory(entityId, range) || []; }
    setTracks(options) { return this._industrial?.setTracks(options) || false; }
    setView(mode, entityId) {
        if (mode === 'none') return this.exitView();
        return this.beginRuntimeView(`component:${this.uuid}`, mode, entityId);
    }
    beginRuntimeView(owner, mode, entityId = this._industrial?.selectedId) {
        if (typeof owner !== 'string' || !owner || !this._industrial?.connected()
            || !['external', 'monitor'].includes(mode) || !this._industrial.entries.get(entityId)?.root.visible) return false;
        if (this._industrial.selectedId !== entityId) this._industrial.select(entityId, false);
        return this._industrial.camera.enter(owner, mode, entityId);
    }
    releaseRuntimeView(owner) { return this._industrial?.camera.release(owner) || false; }
    getRuntimeViewState() { return this._industrial?.camera.getState() || { owner: null, mode: 'none', entityId: '' }; }
    exitView() { return this._industrial?.camera.exit() || false; }
    focusEntity(id) { return this.setView('external', id); }
    getInteractiveObjects() { return this._industrial?.getInteractiveObjects() || super.getInteractiveObjects(); }
    getPickingPolicy() { return this._industrial?.policy || null; }
}

InspectionPatrol.metadata = createMetadata();

export default InspectionPatrol;
