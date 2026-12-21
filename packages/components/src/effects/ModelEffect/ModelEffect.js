import { Component } from '@w3d/core';
import * as THREE from 'three';

const EFFECT_ID_ATTRIBUTE = 'aEffectId';
const EFFECT_MAP_HEIGHT = 1;
const DEFAULT_EFFECT_MAP_WIDTH = 2;
const EPSILON = 0.00001;

const AXIS_MAP = {
    'x+': { axis: [1, 0, 0], reverse: 0 },
    right: { axis: [1, 0, 0], reverse: 0 },
    leftToRight: { axis: [1, 0, 0], reverse: 0 },
    'x-': { axis: [1, 0, 0], reverse: 1 },
    left: { axis: [1, 0, 0], reverse: 1 },
    rightToLeft: { axis: [1, 0, 0], reverse: 1 },
    'y+': { axis: [0, 1, 0], reverse: 0 },
    up: { axis: [0, 1, 0], reverse: 0 },
    bottomToTop: { axis: [0, 1, 0], reverse: 0 },
    'y-': { axis: [0, 1, 0], reverse: 1 },
    down: { axis: [0, 1, 0], reverse: 1 },
    topToBottom: { axis: [0, 1, 0], reverse: 1 },
    'z+': { axis: [0, 0, 1], reverse: 0 },
    forward: { axis: [0, 0, 1], reverse: 0 },
    backToFront: { axis: [0, 0, 1], reverse: 0 },
    'z-': { axis: [0, 0, 1], reverse: 1 },
    backward: { axis: [0, 0, 1], reverse: 1 },
    frontToBack: { axis: [0, 0, 1], reverse: 1 },
    centerOut: { axis: [1, 0, 0], reverse: 0, radial: true },
    'center-out': { axis: [1, 0, 0], reverse: 0, radial: true }
};

const BLENDING_MAP = {
    normal: THREE.NormalBlending,
    additive: THREE.AdditiveBlending,
    subtractive: THREE.SubtractiveBlending,
    multiply: THREE.MultiplyBlending
};

const SIDE_MAP = {
    front: THREE.FrontSide,
    back: THREE.BackSide,
    double: THREE.DoubleSide
};

const deepMerge = (target = {}, source = {}) => {
    const result = { ...target };

    Object.keys(source || {}).forEach((key) => {
        const sourceValue = source[key];
        if (
            sourceValue &&
            typeof sourceValue === 'object' &&
            !Array.isArray(sourceValue) &&
            target[key] &&
            typeof target[key] === 'object' &&
            !Array.isArray(target[key])
        ) {
            result[key] = deepMerge(target[key], sourceValue);
            return;
        }

        result[key] = sourceValue;
    });

    return result;
};

const clamp01 = (value, fallback = 0) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return THREE.MathUtils.clamp(number, 0, 1);
};

const toFiniteNumber = (value, fallback = 0) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
};

const normalizeDurationSeconds = (value, fallback = 0) => {
    const valueObject = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    const fallbackObject = fallback && typeof fallback === 'object' && !Array.isArray(fallback) ? fallback : null;
    const source = valueObject
        ? (valueObject.durationSeconds ?? valueObject.duration ?? valueObject.time ?? valueObject.seconds ?? valueObject.durationMs)
        : value;
    const fallbackSource = fallbackObject
        ? (fallbackObject.durationSeconds ?? fallbackObject.duration ?? fallbackObject.time ?? fallbackObject.seconds ?? fallbackObject.durationMs)
        : fallback;
    const number = Number(source === undefined || source === null || source === '' ? fallbackSource : source);
    if (!Number.isFinite(number)) return 0;
    const usesMilliseconds = source === undefined || source === null || source === ''
        ? !!fallbackObject && Object.prototype.hasOwnProperty.call(fallbackObject, 'durationMs')
        : !!valueObject && Object.prototype.hasOwnProperty.call(valueObject, 'durationMs');
    if (usesMilliseconds) {
        return Math.max(0, number / 1000);
    }
    return Math.max(0, number);
};

const toColor = (value, fallback = '#ffffff') => {
    try {
        return new THREE.Color(value ?? fallback);
    } catch {
        return new THREE.Color(fallback);
    }
};

const normalizeStringList = (value) => {
    if (Array.isArray(value)) {
        return value
            .flatMap((item) => normalizeStringList(item))
            .filter(Boolean);
    }

    if (typeof value === 'string') {
        return value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }

    if (value === null || value === undefined) return [];
    return [String(value).trim()].filter(Boolean);
};

const getMaterialArray = (material) => {
    if (!material) return [];
    return Array.isArray(material) ? material : [material];
};

const createEffectMapTexture = (width) => {
    const texture = new THREE.DataTexture(
        new Uint8Array(width * EFFECT_MAP_HEIGHT * 4),
        width,
        EFFECT_MAP_HEIGHT,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
    );
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
};

export class ModelEffect extends Component {
    static defaultConfig = {
        modelLoaderId: '',
        enabled: true,
        applyOnLoad: true,
        base: {
            enabled: true,
            target: { mode: 'all' },
            color: '#2f86ff',
            opacity: 0.28
        },
        highlight: {
            enabled: false,
            target: { mode: 'meshNames', meshNames: [] },
            meshNames: [],
            colorFrom: '#1677ff',
            colorTo: '#ff3b30',
            speed: 1.2,
            intensity: 1.0,
            opacity: 0.72,
            duration: 0
        },
        sweep: {
            enabled: false,
            target: { mode: 'all' },
            meshNames: [],
            mode: 'linear',
            direction: 'x+',
            color: '#93c5fd',
            speed: 0.45,
            width: 0.12,
            intensity: 1.8,
            opacityBoost: 0.28,
            duration: 0
        },
        render: {
            side: 'double',
            blending: 'normal',
            depthTest: true,
            depthWrite: false
        },
        debug: false
    };

    static methodDefinitions = [
        { name: 'start', title: '启动效果', description: '启用模型效果并重新应用到绑定模型' },
        { name: 'stop', title: '停止效果', description: '停止效果并恢复模型原始材质' },
        { name: 'resetEffect', title: '重置效果', description: '恢复目标模型原始材质和几何属性' },
        {
            name: 'setHighlightMeshes',
            title: '设置高亮 Mesh',
            description: '设置动态高亮的 Mesh 名称列表',
            params: [{
                name: 'meshNames',
                title: 'Mesh 名称列表',
                type: 'array',
                required: true,
                uiType: 'mesh-multi-select',
                optionSource: 'boundModelLoader',
                multiple: true
            }, {
                name: 'duration',
                title: '持续时间（秒）',
                description: '0 表示持续生效，非 0 时到期后自动关闭高亮',
                type: 'number',
                required: false,
                defaultValue: 0,
                min: 0,
                step: 0.1
            }]
        },
        {
            name: 'setSweepEnabled',
            title: '开关扫光',
            description: '启用或禁用扫光效果',
            params: [
                { name: 'enabled', title: '是否启用', type: 'boolean', required: true },
                {
                    name: 'duration',
                    title: '持续时间（秒）',
                    description: '0 表示持续生效，非 0 时到期后自动关闭扫光',
                    type: 'number',
                    required: false,
                    defaultValue: 0,
                    min: 0,
                    step: 0.1
                }
            ]
        }
    ];

    constructor(scene, config = {}) {
        super(scene, config);

        this.elapsedTime = 0;
        this.targetLoader = null;
        this.meshEntries = [];
        this.originalMeshStates = new Map();
        this.sharedMaterial = null;
        this.effectMapTexture = createEffectMapTexture(DEFAULT_EFFECT_MAP_WIDTH);
        this.effectMapWidth = DEFAULT_EFFECT_MAP_WIDTH;
        this.effectDurationTimers = {
            highlight: null,
            sweep: null
        };
        this.bounds = {
            min: new THREE.Vector3(-0.5, -0.5, -0.5),
            max: new THREE.Vector3(0.5, 0.5, 0.5),
            center: new THREE.Vector3(0, 0, 0),
            radius: 1
        };

        this.handleTargetLoadComplete = this.handleTargetLoadComplete.bind(this);
    }

    onMounted() {
        this.sharedMaterial = this.createSharedMaterial();
        this.bindTargetLoader();
        if (this.config.enabled !== false) {
            this.refreshTargets();
            this.syncDurationTimersFromConfigPatch({
                highlight: this.config.highlight,
                sweep: this.config.sweep
            });
        }
    }

    onUpdate(delta) {
        if (!this.sharedMaterial || this.config.enabled === false) return;
        this.elapsedTime += Number.isFinite(delta) ? delta : 0;
        this.sharedMaterial.uniforms.uTime.value = this.elapsedTime;
    }

    updateConfig(newConfig = {}) {
        const previousLoaderId = this.getConfiguredLoaderId();
        this.config = deepMerge(this.config, newConfig);
        const nextLoaderId = this.getConfiguredLoaderId();

        if (!this.sharedMaterial) {
            this.sharedMaterial = this.createSharedMaterial();
        }

        this.updateMaterialUniforms();

        if (previousLoaderId !== nextLoaderId) {
            this.bindTargetLoader();
        }

        if (this.config.enabled === false) {
            this.resetEffect();
            return;
        }

        this.refreshTargets();
        this.syncDurationTimersFromConfigPatch(newConfig);
    }

    onDispose() {
        this.clearAllEffectDurationTimers();
        this.unbindTargetLoader();
        this.resetEffect();
        this.sharedMaterial?.dispose?.();
        this.sharedMaterial = null;
        this.effectMapTexture?.dispose?.();
        this.effectMapTexture = null;
    }

    start() {
        this.config.enabled = true;
        this.refreshTargets();
        this.syncDurationTimersFromConfigPatch({
            highlight: this.config.highlight,
            sweep: this.config.sweep
        });
        return { success: true };
    }

    stop() {
        this.config.enabled = false;
        this.resetEffect();
        return { success: true };
    }

    applyEffect(options = {}) {
        this.updateConfig({
            ...options,
            enabled: options.enabled ?? true
        });
        return { success: true, meshCount: this.meshEntries.length };
    }

    stopEffect() {
        return this.stop();
    }

    resetEffect() {
        this.clearAllEffectDurationTimers();
        this.restoreMeshes();
        this.meshEntries = [];
        if (this.sharedMaterial && this.effectMapTexture) {
            this.updateEffectMap();
        }
        this.emit('effectReset');
        return { success: true };
    }

    refreshTargets() {
        if (this.config.enabled === false) {
            this.resetEffect();
            return { success: false, reason: 'disabled' };
        }

        const loader = this.getTargetLoader();
        if (!loader) {
            this.resetEffect();
            this.debugLog('[ModelEffect] target ModelLoader not found');
            return { success: false, reason: 'loader-not-found' };
        }

        if (loader !== this.targetLoader) {
            this.bindTargetLoader();
        }

        const meshes = this.getLoaderMeshes(loader);
        if (meshes.length === 0) {
            this.resetEffect();
            this.debugLog('[ModelEffect] target ModelLoader has no meshes');
            return { success: false, reason: 'no-meshes' };
        }

        this.restoreMeshes();
        this.updateBounds(meshes, loader);

        const baseMeshes = this.config.base?.enabled === false
            ? new Set()
            : this.resolveTargetMeshes(this.config.base?.target || { mode: 'all' }, meshes);
        const highlightMeshes = this.resolveTargetMeshes(this.config.highlight?.target, meshes, this.config.highlight?.meshNames);
        const sweepMeshNames = normalizeStringList(this.config.sweep?.meshNames);
        const sweepTarget = sweepMeshNames.length > 0
            ? { mode: 'meshNames', meshNames: sweepMeshNames }
            : (this.config.sweep?.target || { mode: 'all' });
        const sweepMeshes = this.resolveTargetMeshes(sweepTarget, meshes);
        const baseSet = this.config.base?.enabled === false
            ? new Set()
            : (baseMeshes.size > 0 ? baseMeshes : new Set(meshes));
        const highlightSet = this.config.highlight?.enabled === false ? new Set() : highlightMeshes;
        const sweepSet = this.config.sweep?.enabled === false ? new Set() : sweepMeshes;

        let effectId = 1;
        const geometryOwners = new Map();
        const entries = [];

        meshes.forEach((mesh) => {
            if (!mesh?.isMesh || !mesh.geometry || !baseSet.has(mesh)) return;
            this.captureOriginalState(mesh);
            const shared = loader.coreLoader?.isSharedGeometry(mesh.geometry);
            const geometry = this.ensureGeometryForEffectId(mesh, effectId, geometryOwners, shared);
            if (!geometry) return;

            mesh.material = this.sharedMaterial;
            entries.push({
                id: effectId,
                mesh,
                name: mesh.name || '',
                highlight: highlightSet.has(mesh),
                sweep: sweepSet.has(mesh)
            });
            effectId += 1;
        });

        this.meshEntries = entries;
        this.updateMaterialUniforms();
        this.updateEffectMap();
        this.emit('effectApplied', {
            meshCount: entries.length,
            highlightCount: entries.filter((entry) => entry.highlight).length,
            sweepCount: entries.filter((entry) => entry.sweep).length
        });

        return { success: entries.length > 0, meshCount: entries.length };
    }

    setHighlightMeshes(meshNames = [], duration = undefined) {
        const nextMeshNames = normalizeStringList(meshNames);
        const nextDuration = normalizeDurationSeconds(duration, this.config.highlight?.duration);
        this.updateConfig({
            highlight: {
                enabled: true,
                meshNames: nextMeshNames,
                target: { mode: 'meshNames', meshNames: nextMeshNames },
                duration: nextDuration
            }
        });
        return { success: true, meshNames: nextMeshNames, duration: nextDuration };
    }

    setSweepEnabled(enabled = true, duration = undefined) {
        const nextEnabled = enabled !== false;
        const nextSweep = { enabled: nextEnabled };
        if (nextEnabled) {
            nextSweep.duration = normalizeDurationSeconds(duration, this.config.sweep?.duration);
        }
        this.updateConfig({ sweep: nextSweep });
        return { success: true, enabled: nextEnabled, duration: nextSweep.duration ?? 0 };
    }

    clearEffectDurationTimer(effectType) {
        const timer = this.effectDurationTimers?.[effectType];
        if (!timer) return;
        clearTimeout(timer);
        this.effectDurationTimers[effectType] = null;
    }

    clearAllEffectDurationTimers() {
        this.clearEffectDurationTimer('highlight');
        this.clearEffectDurationTimer('sweep');
    }

    scheduleEffectDuration(effectType, duration) {
        this.clearEffectDurationTimer(effectType);
        const seconds = normalizeDurationSeconds(duration, 0);
        if (seconds <= 0) return seconds;

        this.effectDurationTimers[effectType] = setTimeout(() => {
            this.effectDurationTimers[effectType] = null;
            if (!this.sharedMaterial || this.config.enabled === false) return;
            this.updateConfig({ [effectType]: { enabled: false } });
            this.emit('effectDurationEnd', { effectType, duration: seconds });
        }, seconds * 1000);
        return seconds;
    }

    syncDurationTimersFromConfigPatch(patch = {}) {
        const highlightPatch = patch?.highlight;
        if (highlightPatch && typeof highlightPatch === 'object' && !Array.isArray(highlightPatch)) {
            if (this.config.highlight?.enabled === false) {
                this.clearEffectDurationTimer('highlight');
            } else {
                this.scheduleEffectDuration('highlight', this.config.highlight?.duration);
            }
        }

        const sweepPatch = patch?.sweep;
        if (sweepPatch && typeof sweepPatch === 'object' && !Array.isArray(sweepPatch)) {
            if (this.config.sweep?.enabled === false) {
                this.clearEffectDurationTimer('sweep');
            } else {
                this.scheduleEffectDuration('sweep', this.config.sweep?.duration);
            }
        }
    }

    getConfiguredLoaderId() {
        return String(
            this.config.modelLoaderId ||
            this.config.selectedLoaderId ||
            this.config.targetLoaderId ||
            ''
        ).trim();
    }

    bindTargetLoader() {
        this.unbindTargetLoader();
        this.targetLoader = this.getTargetLoader();
        if (!this.targetLoader) return;

        this.targetLoader.on?.('loadComplete', this.handleTargetLoadComplete);
        this.targetLoader.on?.('loaded', this.handleTargetLoadComplete);
    }

    unbindTargetLoader() {
        if (!this.targetLoader) return;
        this.targetLoader.off?.('loadComplete', this.handleTargetLoadComplete);
        this.targetLoader.off?.('loaded', this.handleTargetLoadComplete);
    }

    handleTargetLoadComplete() {
        if (this.config.applyOnLoad === false || this.config.enabled === false) return;
        if (typeof window !== 'undefined') {
            window.requestAnimationFrame(() => this.refreshTargets());
            return;
        }
        this.refreshTargets();
    }

    getSceneComponentsSnapshot() {
        const components = [];
        const visited = new Set();
        const addComponent = (component) => {
            if (!component || visited.has(component)) return;
            visited.add(component);
            components.push(component);
        };

        this.scene?.componentManager?.getAll?.().forEach(addComponent);

        const componentMaps = [
            this.scene?.components,
            this.scene?.componentManager?.components
        ].filter(Boolean);

        componentMaps.forEach((componentMap) => {
            const values = typeof componentMap.values === 'function'
                ? componentMap.values()
                : Object.values(componentMap);
            for (const component of values) {
                addComponent(component);
            }
        });

        return components;
    }

    getTargetLoader() {
        const targetId = this.getConfiguredLoaderId();
        if (!targetId) {
            return null;
        }

        const loaders = this.getSceneComponentsSnapshot().filter((component) => {
            return component &&
                typeof component.getAllMeshes === 'function' &&
                (component.model || component.componentScene);
        });

        return loaders.find((component) => {
            const candidates = [
                component.config?.id,
                component.config?.name,
                component.config?.modelLoaderId,
                component.name
            ].map((value) => String(value || '').trim()).filter(Boolean);
            return candidates.includes(targetId);
        }) || null;
    }

    getLoaderMeshes(loader) {
        if (!loader) return [];

        if (typeof loader.getAllMeshes === 'function') {
            return loader.getAllMeshes().filter((mesh) => mesh?.isMesh && mesh.geometry);
        }

        const meshes = [];
        const roots = [loader.model, loader.componentScene].filter(Boolean);
        roots.forEach((root) => {
            root.traverse?.((object) => {
                if (object?.isMesh && object.geometry) meshes.push(object);
            });
        });
        return meshes;
    }

    resolveTargetMeshes(target = {}, allMeshes = [], fallbackMeshNames = []) {
        const targetConfig = target && typeof target === 'object' && !Array.isArray(target)
            ? target
            : { meshNames: target };
        const mode = String(targetConfig.mode || '').trim();

        if (
            mode === 'all' ||
            targetConfig.all === true ||
            targetConfig === true ||
            target === '*' ||
            targetConfig.meshNames === '*'
        ) {
            return new Set(allMeshes);
        }

        const names = new Set();
        [
            targetConfig.meshName,
            targetConfig.meshNames,
            targetConfig.name,
            targetConfig.names,
            targetConfig.targets,
            fallbackMeshNames
        ].forEach((value) => {
            normalizeStringList(value).forEach((name) => names.add(name));
        });

        if (names.size === 0) return new Set();
        return new Set(allMeshes.filter((mesh) => names.has(mesh.name)));
    }

    captureOriginalState(mesh) {
        if (!mesh || this.originalMeshStates.has(mesh)) return;
        const geometry = mesh.geometry || null;
        const effectAttribute = geometry?.getAttribute?.(EFFECT_ID_ATTRIBUTE) || null;

        this.originalMeshStates.set(mesh, {
            material: mesh.material,
            geometry,
            hadEffectAttribute: !!effectAttribute,
            effectAttribute,
            clonedGeometry: null
        });
    }

    ensureGeometryForEffectId(mesh, effectId, geometryOwners, shared = false) {
        if (!mesh?.geometry?.attributes?.position) return null;

        const originalState = this.originalMeshStates.get(mesh);
        let geometry = mesh.geometry;
        const ownerId = geometryOwners.get(geometry.uuid);

        if (shared || (ownerId !== undefined && ownerId !== effectId)) {
            const clonedGeometry = geometry.clone();
            originalState.clonedGeometry = clonedGeometry;
            mesh.geometry = clonedGeometry;
            geometry = clonedGeometry;
        }

        geometryOwners.set(geometry.uuid, effectId);
        this.writeEffectIdAttribute(geometry, effectId);
        return geometry;
    }

    writeEffectIdAttribute(geometry, effectId) {
        const count = geometry?.attributes?.position?.count || 0;
        if (count <= 0) return;

        const values = new Float32Array(count);
        values.fill(effectId);
        geometry.setAttribute(EFFECT_ID_ATTRIBUTE, new THREE.BufferAttribute(values, 1));
        geometry.attributes[EFFECT_ID_ATTRIBUTE].needsUpdate = true;
    }

    restoreMeshes() {
        this.originalMeshStates.forEach((state, mesh) => {
            if (!mesh) return;

            if (state.clonedGeometry && mesh.geometry === state.clonedGeometry) {
                mesh.geometry = state.geometry;
                state.clonedGeometry.dispose?.();
            } else if (mesh.geometry) {
                if (state.hadEffectAttribute && state.effectAttribute) {
                    mesh.geometry.setAttribute(EFFECT_ID_ATTRIBUTE, state.effectAttribute);
                } else {
                    mesh.geometry.deleteAttribute?.(EFFECT_ID_ATTRIBUTE);
                }
            }

            mesh.material = state.material;
            getMaterialArray(mesh.material).forEach((material) => {
                if (material) material.needsUpdate = true;
            });
        });

        this.originalMeshStates.clear();
    }

    updateBounds(meshes = [], loader = null) {
        const box = new THREE.Box3();
        let hasBox = false;

        const roots = loader ? [loader.model, loader.componentScene].filter(Boolean) : [];
        roots.forEach((root) => {
            root.updateWorldMatrix?.(true, true);
            const rootBox = new THREE.Box3().setFromObject(root);
            if (!rootBox.isEmpty()) {
                box.union(rootBox);
                hasBox = true;
            }
        });

        if (!hasBox) {
            meshes.forEach((mesh) => {
                mesh.updateWorldMatrix?.(true, false);
                const meshBox = new THREE.Box3().setFromObject(mesh);
                if (!meshBox.isEmpty()) {
                    box.union(meshBox);
                    hasBox = true;
                }
            });
        }

        if (!hasBox || box.isEmpty()) {
            box.min.set(-0.5, -0.5, -0.5);
            box.max.set(0.5, 0.5, 0.5);
        }

        box.getCenter(this.bounds.center);
        this.bounds.min.copy(box.min);
        this.bounds.max.copy(box.max);
        this.bounds.radius = Math.max(EPSILON, this.bounds.center.distanceTo(box.max));
    }

    createSharedMaterial() {
        const material = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uEffectMap: { value: this.effectMapTexture },
                uEffectMapWidth: { value: this.effectMapWidth },
                uBaseColor: { value: toColor(this.config.base?.color, '#2f86ff') },
                uBaseOpacity: { value: clamp01(this.config.base?.opacity, 0.28) },
                uHighlightColorFrom: { value: toColor(this.config.highlight?.colorFrom, '#1677ff') },
                uHighlightColorTo: { value: toColor(this.config.highlight?.colorTo, '#ff3b30') },
                uHighlightSpeed: { value: toFiniteNumber(this.config.highlight?.speed, 1.2) },
                uHighlightIntensity: { value: toFiniteNumber(this.config.highlight?.intensity, 1.0) },
                uHighlightOpacity: { value: clamp01(this.config.highlight?.opacity, 0.72) },
                uSweepColor: { value: toColor(this.config.sweep?.color, '#93c5fd') },
                uSweepSpeed: { value: toFiniteNumber(this.config.sweep?.speed, 0.45) },
                uSweepWidth: { value: Math.max(EPSILON, toFiniteNumber(this.config.sweep?.width, 0.12)) },
                uSweepIntensity: { value: toFiniteNumber(this.config.sweep?.intensity, 1.8) },
                uSweepOpacityBoost: { value: clamp01(this.config.sweep?.opacityBoost, 0.28) },
                uSweepMode: { value: this.resolveSweepMode() },
                uSweepAxis: { value: this.resolveSweepAxis() },
                uSweepReverse: { value: this.resolveSweepReverse() },
                uBoundsMin: { value: this.bounds.min.clone() },
                uBoundsMax: { value: this.bounds.max.clone() },
                uBoundsCenter: { value: this.bounds.center.clone() },
                uBoundsRadius: { value: this.bounds.radius }
            },
            vertexShader: `
                attribute float ${EFFECT_ID_ATTRIBUTE};
                varying float vEffectId;
                varying vec3 vWorldPosition;

                void main() {
                    vEffectId = ${EFFECT_ID_ATTRIBUTE};
                    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                    vWorldPosition = worldPosition.xyz;
                    gl_Position = projectionMatrix * viewMatrix * worldPosition;
                }
            `,
            fragmentShader: `
                precision highp float;

                uniform float uTime;
                uniform sampler2D uEffectMap;
                uniform float uEffectMapWidth;
                uniform vec3 uBaseColor;
                uniform float uBaseOpacity;
                uniform vec3 uHighlightColorFrom;
                uniform vec3 uHighlightColorTo;
                uniform float uHighlightSpeed;
                uniform float uHighlightIntensity;
                uniform float uHighlightOpacity;
                uniform vec3 uSweepColor;
                uniform float uSweepSpeed;
                uniform float uSweepWidth;
                uniform float uSweepIntensity;
                uniform float uSweepOpacityBoost;
                uniform float uSweepMode;
                uniform vec3 uSweepAxis;
                uniform float uSweepReverse;
                uniform vec3 uBoundsMin;
                uniform vec3 uBoundsMax;
                uniform vec3 uBoundsCenter;
                uniform float uBoundsRadius;

                varying float vEffectId;
                varying vec3 vWorldPosition;

                vec4 readEffectFlags(float id) {
                    float safeId = clamp(floor(id + 0.5), 0.0, uEffectMapWidth - 1.0);
                    float x = (safeId + 0.5) / uEffectMapWidth;
                    return texture2D(uEffectMap, vec2(x, 0.5));
                }

                float getLinearSweepCoord() {
                    vec3 extent = max(uBoundsMax - uBoundsMin, vec3(0.00001));
                    vec3 normalizedPosition = clamp((vWorldPosition - uBoundsMin) / extent, vec3(0.0), vec3(1.0));
                    float coord = dot(normalizedPosition, uSweepAxis);
                    return mix(coord, 1.0 - coord, step(0.5, uSweepReverse));
                }

                float getRadialSweepCoord() {
                    return clamp(distance(vWorldPosition, uBoundsCenter) / max(uBoundsRadius, 0.00001), 0.0, 1.0);
                }

                float getSweepMask() {
                    float coord = mix(getLinearSweepCoord(), getRadialSweepCoord(), step(0.5, uSweepMode));
                    float progress = fract(uTime * uSweepSpeed);
                    float distanceToBand = abs(coord - progress);
                    distanceToBand = min(distanceToBand, 1.0 - distanceToBand);
                    return 1.0 - smoothstep(0.0, max(uSweepWidth, 0.00001), distanceToBand);
                }

                void main() {
                    vec4 flags = readEffectFlags(vEffectId);
                    float highlightEnabled = flags.r;
                    float sweepEnabled = flags.g;

                    vec3 color = uBaseColor;
                    float opacity = uBaseOpacity;

                    float highlightPhase = 0.5 + 0.5 * sin(uTime * uHighlightSpeed * 6.28318530718);
                    vec3 highlightColor = mix(uHighlightColorFrom, uHighlightColorTo, highlightPhase);
                    color = mix(color, highlightColor, clamp(highlightEnabled * uHighlightIntensity, 0.0, 1.0));
                    opacity = max(opacity, highlightEnabled * uHighlightOpacity);

                    float sweepMask = getSweepMask() * sweepEnabled;
                    color += uSweepColor * sweepMask * uSweepIntensity;
                    opacity = max(opacity, uBaseOpacity + sweepMask * uSweepOpacityBoost);

                    gl_FragColor = vec4(color, clamp(opacity, 0.0, 1.0));
                }
            `,
            transparent: true,
            depthWrite: this.config.render?.depthWrite !== true ? false : true,
            depthTest: this.config.render?.depthTest !== false,
            side: SIDE_MAP[this.config.render?.side] ?? THREE.DoubleSide,
            blending: BLENDING_MAP[this.config.render?.blending] ?? THREE.NormalBlending
        });

        material.name = 'W3D_ModelEffect_SharedMaterial';
        return material;
    }

    updateMaterialUniforms() {
        if (!this.sharedMaterial) return;
        const uniforms = this.sharedMaterial.uniforms;

        uniforms.uEffectMap.value = this.effectMapTexture;
        uniforms.uEffectMapWidth.value = this.effectMapWidth;
        uniforms.uBaseColor.value.copy(toColor(this.config.base?.color, '#2f86ff'));
        uniforms.uBaseOpacity.value = clamp01(this.config.base?.opacity, 0.28);
        uniforms.uHighlightColorFrom.value.copy(toColor(this.config.highlight?.colorFrom, '#1677ff'));
        uniforms.uHighlightColorTo.value.copy(toColor(this.config.highlight?.colorTo, '#ff3b30'));
        uniforms.uHighlightSpeed.value = toFiniteNumber(this.config.highlight?.speed, 1.2);
        uniforms.uHighlightIntensity.value = toFiniteNumber(this.config.highlight?.intensity, 1.0);
        uniforms.uHighlightOpacity.value = clamp01(this.config.highlight?.opacity, 0.72);
        uniforms.uSweepColor.value.copy(toColor(this.config.sweep?.color, '#93c5fd'));
        uniforms.uSweepSpeed.value = toFiniteNumber(this.config.sweep?.speed, 0.45);
        uniforms.uSweepWidth.value = Math.max(EPSILON, toFiniteNumber(this.config.sweep?.width, 0.12));
        uniforms.uSweepIntensity.value = toFiniteNumber(this.config.sweep?.intensity, 1.8);
        uniforms.uSweepOpacityBoost.value = clamp01(this.config.sweep?.opacityBoost, 0.28);
        uniforms.uSweepMode.value = this.resolveSweepMode();
        uniforms.uSweepAxis.value.copy(this.resolveSweepAxis());
        uniforms.uSweepReverse.value = this.resolveSweepReverse();
        uniforms.uBoundsMin.value.copy(this.bounds.min);
        uniforms.uBoundsMax.value.copy(this.bounds.max);
        uniforms.uBoundsCenter.value.copy(this.bounds.center);
        uniforms.uBoundsRadius.value = this.bounds.radius;

        this.sharedMaterial.depthWrite = this.config.render?.depthWrite === true;
        this.sharedMaterial.depthTest = this.config.render?.depthTest !== false;
        this.sharedMaterial.side = SIDE_MAP[this.config.render?.side] ?? THREE.DoubleSide;
        this.sharedMaterial.blending = BLENDING_MAP[this.config.render?.blending] ?? THREE.NormalBlending;
        this.sharedMaterial.needsUpdate = true;
    }

    updateEffectMap() {
        const width = Math.max(DEFAULT_EFFECT_MAP_WIDTH, this.meshEntries.length + 1);
        if (!this.effectMapTexture || this.effectMapWidth !== width) {
            this.effectMapTexture?.dispose?.();
            this.effectMapTexture = createEffectMapTexture(width);
            this.effectMapWidth = width;
        }

        const data = this.effectMapTexture.image.data;
        data.fill(0);

        this.meshEntries.forEach((entry) => {
            const offset = entry.id * 4;
            data[offset] = entry.highlight ? 255 : 0;
            data[offset + 1] = entry.sweep ? 255 : 0;
            data[offset + 2] = 255;
            data[offset + 3] = 255;
        });

        this.effectMapTexture.needsUpdate = true;
        this.updateMaterialUniforms();
    }

    resolveSweepDirection() {
        const direction = String(this.config.sweep?.direction || '').trim();
        return AXIS_MAP[direction] || AXIS_MAP['x+'];
    }

    resolveSweepAxis() {
        const axis = this.resolveSweepDirection().axis || [1, 0, 0];
        return new THREE.Vector3(axis[0], axis[1], axis[2]);
    }

    resolveSweepReverse() {
        return this.resolveSweepDirection().reverse ? 1 : 0;
    }

    resolveSweepMode() {
        const mode = String(this.config.sweep?.mode || '').trim();
        const direction = this.resolveSweepDirection();
        return mode === 'radial' || direction.radial ? 1 : 0;
    }

    debugLog(...args) {
        if (this.config.debug) {
            console.log(...args);
        }
    }
}

export default ModelEffect;
