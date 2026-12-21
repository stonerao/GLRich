import { catalogDefaultConfig } from '../../catalog/defaults/RealtimeEntityTracker.js';
import { Component, ModelLoader as CoreModelLoader } from '@w3d/core';
import * as THREE from 'three';
import { IndustrialTracker } from './industrial/runtime.js';
import { validateIndustrialTracking, industrialTrackingMethods, trackingEvents } from './industrial/config.js';
import {
    GEO_FIT_METHODS,
    createTrafficGeoCoordinateTransformer
} from '../../traffic/TrafficRoadsideDeviceManager/index.js';

const ENTITY_ID_KEY = '__w3dRealtimeEntityId';
const ENTITY_ARRAY_KEYS = ['entities', 'data', 'list', 'rows', 'items', 'records', 'result'];
const TWO_PI = Math.PI * 2;

function clampNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function hasValue(value) {
    return value !== null && value !== undefined && String(value).trim() !== '';
}

function firstFiniteNumber(...values) {
    for (const value of values) {
        const n = Number(value);
        if (Number.isFinite(n)) return n;
    }
    return undefined;
}

function normalizeText(value, fallback = '') {
    if (value === null || value === undefined) return fallback;
    return String(value).trim() || fallback;
}

function normalizeBoolean(value, fallback = true) {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;

    const text = String(value).trim().toLowerCase();
    if (['false', '0', 'no', 'off', 'hidden'].includes(text)) return false;
    if (['true', '1', 'yes', 'on', 'visible'].includes(text)) return true;
    return fallback;
}

function ensureVector3(value, fallback = [0, 0, 0]) {
    if (Array.isArray(value)) {
        return [
            clampNumber(value[0], fallback[0]),
            clampNumber(value[1], fallback[1]),
            clampNumber(value[2], fallback[2])
        ];
    }

    if (value && typeof value === 'object') {
        return [
            clampNumber(value.x, fallback[0]),
            clampNumber(value.y, fallback[1]),
            clampNumber(value.z, fallback[2])
        ];
    }

    return [...fallback];
}

function deepMerge(target, source) {
    const base = target && typeof target === 'object' ? target : {};
    const patch = source && typeof source === 'object' ? source : {};
    const result = { ...base };

    Object.keys(patch).forEach((key) => {
        const value = patch[key];
        if (
            value
            && typeof value === 'object'
            && !Array.isArray(value)
            && base[key]
            && typeof base[key] === 'object'
            && !Array.isArray(base[key])
        ) {
            result[key] = deepMerge(base[key], value);
            return;
        }

        result[key] = value;
    });

    return result;
}

function getByPath(source, path, fallback = undefined) {
    if (!path) return source === undefined ? fallback : source;
    const keys = String(path).split('.').filter(Boolean);
    let current = source;

    for (const key of keys) {
        if (current === null || current === undefined) return fallback;
        current = current[key];
    }

    return current === undefined ? fallback : current;
}

function pickByAliases(source, aliases, fallback = undefined) {
    for (const alias of aliases) {
        const value = getByPath(source, alias, undefined);
        if (hasValue(value)) return value;
    }
    return fallback;
}

function normalizeArrayPayload(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== 'object') return [];

    for (const key of ENTITY_ARRAY_KEYS) {
        if (Array.isArray(data[key])) return data[key];
    }

    return [];
}

function normalizeType(value) {
    const type = normalizeText(value, 'vehicle').toLowerCase();
    if (['drone', 'uav', '无人机'].includes(type)) return 'drone';
    if (['agv', 'robot', '机器人'].includes(type)) return 'agv';
    if (['car', 'truck', 'vehicle', '车辆', '车'].includes(type)) return 'vehicle';
    return type || 'vehicle';
}

function normalizeColorValue(value, fallback = '#38bdf8') {
    if (typeof value !== 'string') return fallback;
    const text = value.trim();
    return text || fallback;
}

function cloneInstancedMaterial(material) {
    if (Array.isArray(material)) {
        return material.map((item) => cloneInstancedMaterial(item));
    }

    const cloned = material?.clone?.() || new THREE.MeshStandardMaterial({ color: '#ffffff' });
    cloned.vertexColors = true;
    cloned.needsUpdate = true;
    return cloned;
}

function looksUnsetOrigin(origin = [0, 0, 0]) {
    return Math.abs(origin[0]) < 1e-9 && Math.abs(origin[1]) < 1e-9 && Math.abs(origin[2]) < 1e-9;
}

function createColor(value, fallback = '#38bdf8') {
    try {
        return new THREE.Color(value || fallback);
    } catch {
        return new THREE.Color(fallback);
    }
}

function normalizeCoordinateSystem(raw = {}) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const rawMode = normalizeText(source.mode, 'auto').toLowerCase();
    const modeMap = {
        xyz: 'local',
        local: 'local',
        auto: 'auto',
        geo: 'geo-origin',
        'geo-origin': 'geo-origin',
        geoorigin: 'geo-origin',
        'geo-fit': 'geo-fit',
        geofit: 'geo-fit'
    };
    const fitting = source.fitting && typeof source.fitting === 'object' ? source.fitting : {};
    const fitMethod = normalizeText(source.fitMethod ?? fitting.method, GEO_FIT_METHODS.NONE);
    const controlPoints = Array.isArray(source.controlPoints)
        ? source.controlPoints
        : (Array.isArray(fitting.controlPoints) ? fitting.controlPoints : []);
    const origin = ensureVector3(source.originLngLatAlt ?? source.origin ?? [0, 0, 0]);

    return {
        ...source,
        mode: modeMap[rawMode] || 'auto',
        origin,
        originLngLatAlt: origin,
        fitMethod,
        controlPoints,
        fitting: {
            ...fitting,
            method: fitMethod,
            controlPoints
        }
    };
}

function extractGeoPosition(source, coordinateMode = 'auto') {
    const directLng = firstFiniteNumber(source.lng, source.lon, source.longitude, source.long);
    const directLat = firstFiniteNumber(source.lat, source.latitude);
    if (directLng !== undefined && directLat !== undefined) {
        return [
            directLng,
            directLat,
            firstFiniteNumber(source.alt, source.altitude, source.height, source.elevation, source.y) ?? 0
        ];
    }

    const objectCandidates = [source.geo, source.lngLat, source.lonLat, source.llh, source.position, source.coordinate];
    for (const candidate of objectCandidates) {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
        const lng = firstFiniteNumber(candidate.lng, candidate.lon, candidate.longitude, candidate.long);
        const lat = firstFiniteNumber(candidate.lat, candidate.latitude);
        if (lng !== undefined && lat !== undefined) {
            return [
                lng,
                lat,
                firstFiniteNumber(candidate.alt, candidate.altitude, candidate.height, candidate.elevation, candidate.y) ?? 0
            ];
        }
    }

    const arrayCandidates = [source.geo, source.lngLat, source.lonLat, source.llh];
    if (coordinateMode === 'geo-origin' || coordinateMode === 'geo-fit') {
        arrayCandidates.push(source.position, source.coordinates, source.coordinate);
    }

    for (const candidate of arrayCandidates) {
        if (!Array.isArray(candidate) || candidate.length < 2) continue;
        return [
            clampNumber(candidate[0], 0),
            clampNumber(candidate[1], 0),
            clampNumber(candidate[2], 0)
        ];
    }

    return null;
}

function extractLocalPosition(source) {
    const x = firstFiniteNumber(source.x, source.position?.x, source.xyz?.x, source.coordinate?.x, source.coordinates?.x);
    const z = firstFiniteNumber(source.z, source.position?.z, source.xyz?.z, source.coordinate?.z, source.coordinates?.z);
    if (x !== undefined && z !== undefined) {
        return [
            x,
            firstFiniteNumber(source.y, source.position?.y, source.xyz?.y, source.coordinate?.y, source.coordinates?.y, source.alt, source.height) ?? 0,
            z
        ];
    }

    const candidate = Array.isArray(source.position)
        ? source.position
        : (Array.isArray(source.xyz) ? source.xyz : null);
    if (candidate && candidate.length >= 3) {
        return [
            clampNumber(candidate[0], 0),
            clampNumber(candidate[1], 0),
            clampNumber(candidate[2], 0)
        ];
    }

    return null;
}

function resolvePosition(source, config, transformer) {
    const coordinateSystem = normalizeCoordinateSystem(config.coordinateSystem);
    const geo = extractGeoPosition(source, coordinateSystem.mode);
    const local = extractLocalPosition(source);
    const shouldUseGeo = !!geo && (
        coordinateSystem.mode === 'geo-origin'
        || coordinateSystem.mode === 'geo-fit'
        || (coordinateSystem.mode === 'auto' && !local)
        || (coordinateSystem.mode === 'auto' && transformer?.hasFit)
    );

    if (shouldUseGeo && transformer) {
        const converted = coordinateSystem.mode === 'geo-fit' || (coordinateSystem.mode === 'auto' && transformer.hasFit)
            ? transformer.geoToModel(geo)
            : transformer.geoToLocal(geo);
        return ensureVector3(converted, [0, 0, 0]);
    }

    if (local) return local;

    if (geo && transformer) {
        return ensureVector3(transformer.geoToLocal(geo), [0, 0, 0]);
    }

    return [0, 0, 0];
}

function normalizeAngle(value, unit = 'deg') {
    const n = Number(value);
    if (!Number.isFinite(n)) return undefined;
    return unit === 'rad' ? n : THREE.MathUtils.degToRad(n);
}

function normalizeYawFromMovement(current, previous, fallback = 0) {
    if (!previous) return fallback;
    const dx = current[0] - previous[0];
    const dz = current[2] - previous[2];
    if ((dx * dx + dz * dz) <= 1e-8) return fallback;
    return Math.atan2(dx, dz);
}

function normalizeRotation(source, position, previousRecord, config) {
    const angleUnit = normalizeText(config.orientation?.angleUnit, 'deg').toLowerCase() === 'rad' ? 'rad' : 'deg';
    const explicitYaw = pickByAliases(source, ['yaw', 'heading', 'angle', 'bearing', 'direction'], undefined);
    const yaw = explicitYaw !== undefined
        ? normalizeAngle(explicitYaw, angleUnit)
        : normalizeYawFromMovement(position, previousRecord?.targetPosition?.toArray?.(), previousRecord?.targetYaw ?? 0);
    const pitch = normalizeAngle(pickByAliases(source, ['pitch'], 0), angleUnit) ?? 0;
    const roll = normalizeAngle(pickByAliases(source, ['roll'], 0), angleUnit) ?? 0;

    return { yaw: yaw ?? 0, pitch, roll };
}

function getForwardAxisYawOffset(axis = 'z+') {
    switch (String(axis || 'z+').toLowerCase()) {
        case 'z-':
            return Math.PI;
        case 'x+':
            return -Math.PI / 2;
        case 'x-':
            return Math.PI / 2;
        default:
            return 0;
    }
}

function shortestAngleLerp(from, to, t) {
    const delta = ((((to - from) % TWO_PI) + (Math.PI * 3)) % TWO_PI) - Math.PI;
    return from + delta * t;
}

function easeValue(t, easing = 'smoothstep') {
    const v = Math.max(0, Math.min(1, t));
    if (easing === 'linear') return v;
    if (easing === 'easeInOutCubic') {
        return v < 0.5 ? 4 * v * v * v : 1 - ((-2 * v + 2) ** 3) / 2;
    }
    return v * v * (3 - 2 * v);
}

function formatTemplate(template, entity) {
    const source = {
        ...(entity.raw || {}),
        ...(entity.raw?.data || {}),
        ...(entity.data || {}),
        ...entity,
        raw: entity.raw || {},
        data: entity.raw?.data || entity.data || {}
    };
    return String(template || '')
        .replace(/\\n/g, '\n')
        .replace(/\{([^{}]+)\}/g, (match, path) => {
            const value = getByPath(source, String(path).trim(), '');
            if (value === null || value === undefined) return '';
            if (typeof value === 'object') {
                try {
                    return JSON.stringify(value);
                } catch {
                    return '';
                }
            }
            return String(value);
        });
}

function disposeMaterial(material) {
    if (!material) return;
    if (Array.isArray(material)) {
        material.forEach(disposeMaterial);
        return;
    }
    if (material.map) material.map.dispose();
    material.dispose?.();
}

function disposeObject3D(object) {
    if (!object) return;
    object.traverse((child) => {
        child.geometry?.dispose?.();
        disposeMaterial(child.material);
    });
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function createTextSprite(text, labelConfig = {}) {
    if (typeof document === 'undefined') return null;

    const style = labelConfig.style || {};
    const lines = String(text || '').split('\n').filter((line, index, array) => line || array.length === 1 || index < array.length);
    const fontSize = Math.max(10, clampNumber(style.fontSize, 28));
    const fontFamily = style.fontFamily || 'Arial, sans-serif';
    const fontWeight = style.fontWeight || '600';
    const lineHeight = Math.max(fontSize + 4, clampNumber(style.lineHeight, Math.round(fontSize * 1.25)));
    const paddingX = Math.max(0, clampNumber(style.paddingX, 16));
    const paddingY = Math.max(0, clampNumber(style.paddingY, 8));
    const borderWidth = Math.max(0, clampNumber(style.borderWidth, 1));
    const radius = Math.max(0, clampNumber(style.radius, 8));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    const textWidth = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 1);
    const width = Math.ceil(textWidth + paddingX * 2 + borderWidth * 2);
    const height = Math.ceil(lines.length * lineHeight + paddingY * 2 + borderWidth * 2);

    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    ctx.scale(dpr, dpr);
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    drawRoundedRect(ctx, borderWidth / 2, borderWidth / 2, width - borderWidth, height - borderWidth, radius);
    ctx.fillStyle = style.backgroundColor || 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    if (borderWidth > 0) {
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = style.borderColor || 'rgba(148, 163, 184, 0.35)';
        ctx.stroke();
    }

    ctx.fillStyle = style.color || '#ffffff';
    lines.forEach((line, index) => {
        const y = paddingY + borderWidth + lineHeight * index + lineHeight / 2;
        ctx.fillText(line, width / 2, y);
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: labelConfig.depthTest !== false,
        depthWrite: false
    });
    const sprite = new THREE.Sprite(material);
    const size = Math.max(0.1, clampNumber(labelConfig.size, 1));
    sprite.scale.set((width / 100) * size, (height / 100) * size, 1);
    sprite.renderOrder = clampNumber(labelConfig.renderOrder, 20);
    return sprite;
}

function toPlainEntity(record) {
    if (!record) return null;
    return {
        id: record.id,
        type: record.type,
        name: record.name,
        position: {
            x: record.targetPosition.x,
            y: record.targetPosition.y,
            z: record.targetPosition.z
        },
        rotation: {
            yaw: record.targetYaw,
            pitch: record.targetPitch,
            roll: record.targetRoll
        },
        visible: record.visible,
        stale: record.stale,
        raw: record.raw
    };
}

export class RealtimeEntityTracker extends Component {
    static defaultConfig = catalogDefaultConfig;

    static methodDefinitions = [
        ...industrialTrackingMethods,
        {
            name: 'updateData',
            title: '更新实时位置',
            description: '接收无人机、AGV 或车辆数组，按 id 平滑移动到新位置',
            params: [
                { name: 'data', title: '实体数组或接口数据', type: 'array', required: true }
            ]
        },
        {
            name: 'setData',
            title: '替换实时实体',
            description: '替换当前实体列表并重建实时位置',
            params: [
                { name: 'data', title: '实体数组或接口数据', type: 'array', required: true }
            ]
        },
        {
            name: 'followEntity',
            title: '跟随实体',
            description: '让相机跟随指定无人机、AGV 或车辆',
            params: [
                { name: 'id', title: '实体 ID', type: 'string', required: true }
            ]
        },
        {
            name: 'unfollowEntity',
            title: '取消跟随',
            description: '取消当前相机跟随',
            params: []
        },
        {
            name: 'focusEntity',
            title: '聚焦实体',
            description: '将相机移动到指定实体附近',
            params: [
                { name: 'id', title: '实体 ID', type: 'string', required: true }
            ]
        },
        {
            name: 'selectEntity',
            title: '选中实体',
            description: '选中指定实体并显示信息标签',
            params: [
                { name: 'id', title: '实体 ID', type: 'string', required: true }
            ]
        }
    ];
    static eventDefinitions = trackingEvents;

    onCreate() {
        this.config = deepMerge(this.constructor.defaultConfig, this.config || {});
        this.entities = new Map();
        this._liveEntities = new Map();
        this._history = null;
        this._runtimeFollow = null;
        this.interactiveObjects = [];
        this.selectedEntityId = '';
        this.hoveredEntityId = '';
        this.transformer = this._createCoordinateTransformer();
        this.modelLoader = this.scene?.loaderManager?.getModelLoader?.() || new CoreModelLoader();
        this.instancedEntries = [];
        this.modelMeshCache = new Map();
        this.entityOrder = [];
        this._modelLoadToken = 0;
        this._dummy = new THREE.Object3D();
        this._color = new THREE.Color();
        this._modelOffset = new THREE.Vector3();
        this._modelEuler = new THREE.Euler();
        this.root = new THREE.Group();
        this.root.name = `${this.name}_realtime_entities`;
        this.instanceRoot = new THREE.Group();
        this.instanceRoot.name = `${this.name}_instances`;
        this.root.add(this.instanceRoot);
        this.componentScene.add(this.root);

        this._handleClick = this._handleClick.bind(this);
        this._handleMouseEnter = this._handleMouseEnter.bind(this);
        this._handleMouseLeave = this._handleMouseLeave.bind(this);
        this.on('click', this._handleClick);
        this.on('mouseenter', this._handleMouseEnter);
        this.on('mouseleave', this._handleMouseLeave);
    }

    onMounted() {
        if (this.config.industrial.enabled) return this._enableIndustrial();
        this._rebuildInstancedModel();
        this.setData(this.config.source?.initialData || [], { immediate: true });
    }

    updateConfig(newConfig = {}) {
        const previousCoordinate = this.config.coordinateSystem || {};
        const previousModel = this.config.model || {};

        const next = deepMerge(this.config || {}, newConfig || {});
        validateIndustrialTracking(next.industrial);
        if (this._history && next.industrial.enabled !== this.config.industrial.enabled) throw new Error('切换跟踪时间来源前请退出历史回放');
        this.config = next;
        if (next.industrial.enabled) {
            if (!this._industrial) return this._enableIndustrial();
            if (newConfig.industrial) this._industrial.configure(!['models', 'types', 'factoryModelRef', 'renderLayer', 'labelLayer'].some(key => Object.hasOwn(newConfig.industrial, key)));
            return;
        }
        if (this._industrial) {
            this._industrial.dispose(); this._industrial = null; this.entities.clear(); this._liveEntities.clear();
            this.root.visible = true; this._rebuildInstancedModel(); this.setData(this.config.source.initialData, { immediate: true });
        }
        if (newConfig.follow) this._runtimeFollow = null;
        if (newConfig.coordinateSystem && newConfig.coordinateSystem !== previousCoordinate) {
            this.transformer = this._createCoordinateTransformer();
        }

        const nextModel = this.config.model || {};
        const modelAssetChanged = newConfig.model && (
            previousModel.url !== nextModel.url
            || previousModel.fitSize !== nextModel.fitSize
        );
        const modelTransformChanged = newConfig.model && !modelAssetChanged;
        if (modelAssetChanged) {
            this._rebuildInstancedModel();
        } else if (modelTransformChanged) {
            this._refreshAllInstances();
        }

        this.entities.forEach((record) => {
            this._syncEntitySprites(record);
            this._applyEntityTransform(record, 1);
        });
    }

    onHiddenUpdate() {
        this._industrial?.updateState();
    }

    onUpdate() {
        if (this._industrial) { this._industrial.update(); return; }
        const now = Date.now();
        this.entities.forEach((record) => {
            this._updateEntityAnimation(record, now);
            if (!this._history) this._updateStaleState(record, now);
        });
        this._updateFollowCamera();
    }

    onDispose() {
        this._industrial?.dispose(); this._industrial = null;
        this._runtimeFollow = null;
        this.off('click', this._handleClick);
        this.off('mouseenter', this._handleMouseEnter);
        this.off('mouseleave', this._handleMouseLeave);
        this.entities.forEach((record) => this._disposeEntityRecord(record));
        this.entities.clear();
        this._liveEntities.clear();
        this._history = null;
        this._disposeInstancedEntries();
        this.modelMeshCache.forEach((items) => {
            items.forEach((item) => {
                item.geometry?.dispose?.();
                disposeMaterial(item.material);
            });
        });
        this.modelMeshCache.clear();
        this.interactiveObjects = [];
    }

    updateData(data, options = {}) {
        if (this._industrial) throw new Error('工业实体由固定会话采样，不能用外部列表覆盖');
        const rows = normalizeArrayPayload(data).slice(0, Math.max(1, clampNumber(this.config.maxEntities, 500)));
        const replace = options.replace === true || data?.replace === true || false;
        const entities = rows.map((item, index) => this._normalizeEntity(item, index)).filter(Boolean);
        if (replace) this._liveEntities.clear();
        entities.forEach(entity => this._liveEntities.set(entity.id, entity));
        // 历史画面与实时缓存分离；实时轮询继续接收，但不能覆盖正在复盘的快照。
        if (this._history) return this.getAllEntities();
        return this._renderEntities(entities, { ...options, replace });
    }

    getTimeState() {
        return this._history
            ? { mode: 'history', at: this._history.at, owner: this._history.owner }
            : { mode: 'live', at: null, owner: null };
    }

    showHistoricalSnapshot(owner, at, rows) {
        if (typeof owner !== 'string' || !owner.trim()) throw new Error('历史回放缺少控制器引用');
        if (this._history && this._history.owner !== owner) throw new Error('当前实体跟踪已由另一个时间控制器接管');
        if (!Number.isFinite(at)) throw new Error('历史快照缺少有效时间');
        if (!Array.isArray(rows) || rows.length > Math.max(1, clampNumber(this.config.maxEntities, 500))) throw new Error('历史快照必须是未超出实体容量的完整数组');
        const ids = new Set();
        for (const row of rows) {
            const id = typeof row?.id === 'string' || typeof row?.id === 'number' && Number.isFinite(row.id) ? normalizeText(row.id) : '';
            const position = row?.position;
            if (!id || ids.has(id)) throw new Error('历史实体必须具有唯一且稳定的 id');
            if (this._industrial && !this._industrial.snapshot?.objects.some(entity => entity.id === id && entity.type === (row.raw?.type || row.type))) throw new Error('工业历史实体必须引用当前固定配置中的实体和类型');
            if (!position || ![position.x, position.y, position.z].every(Number.isFinite)) throw new Error('历史实体需要场景本地坐标 position.x/y/z');
            ids.add(id);
        }
        const entities = rows.map((row, index) => this._normalizeEntity(row, index, true));
        this._history = { owner, at };
        this._renderEntities(entities, { replace: true, immediate: true });
        this._industrial?.update();
        this.emit('timeChange', this.getTimeState());
        return this.getTimeState();
    }

    resumeLive(owner) {
        if (!this._history) return this.getTimeState();
        if (this._history.owner !== owner) throw new Error('只能由当前时间控制器结束历史回放');
        this._history = null;
        this._renderEntities([...this._liveEntities.values()], { replace: true, immediate: true });
        if (this._industrial) this._industrial.update();
        else this.entities.forEach(record => this._updateStaleState(record));
        this.emit('timeChange', this.getTimeState());
        return this.getTimeState();
    }

    _renderEntities(entities, options = {}) {
        const seen = new Set();

        entities.forEach(entity => {
            seen.add(entity.id);

            const record = this.entities.get(entity.id);
            if (record) {
                this._updateEntityRecord(record, entity, options);
            } else {
                this._createEntityRecord(entity, options);
            }
        });

        if (options.replace) {
            Array.from(this.entities.keys()).forEach((id) => {
                if (!seen.has(id)) this._removeEntity(id);
            });
        }

        this._syncEntityOrder();
        this._refreshAllInstances();
        this._rebuildInteractiveObjects();
        this.scene?.eventSystem?.invalidateInteractiveCache?.();
        this.emit('entityUpdate', {
            count: this.entities.size,
            updatedIds: Array.from(seen)
        });

        return this.getAllEntities();
    }

    setData(data, options = {}) {
        return this.updateData(data, { ...options, replace: true });
    }

    async _enableIndustrial() {
        this._modelLoadToken++; this._stopPolling(); this._disposeInstancedEntries();
        this.entities.forEach(record => this._disposeEntityRecord(record)); this.entities.clear(); this._liveEntities.clear();
        this._industrial = new IndustrialTracker(this);
        await this._industrial.mount();
        this._industrial.update();
    }

    validateConfig(patch = {}) { const next = deepMerge(this.config, patch); validateIndustrialTracking(next.industrial); return next; }
    getStatus() { return { ...(this._industrial?.status() || { state: this.instancedEntries.length ? 'ready' : 'loading', ready: this.instancedEntries.length > 0, timeDomain: 'wall', ...this.getTimeState(), count: this.entities.size, selectedId: this.selectedEntityId }), runtimeFollow: this.getRuntimeFollowState() }; }
    getPickingPolicy() { return this._industrial?.policy || null; }
    setCategory(category) { this.updateConfig({ industrial: { category } }); this._industrial?.changeVisibility(true); return this.getStatus(); }
    setEntityFilter(entityIds) {
        if (!Array.isArray(entityIds)) throw new Error('实体筛选需要已有 ID 数组');
        if (this._industrial?.snapshot && entityIds.some(id => !this._industrial.snapshot.objects.some(object => object.id === id))) throw new Error('实体筛选包含当前会话中不存在的 ID');
        this.updateConfig({ industrial: { entityIds } }); return this.getStatus();
    }
    refreshBindings() { this._industrial?.configure(); this._industrial?.update(); return this.getStatus(); }
    /** @param {string[] | null} ids @param {{owner?: string}} [options] */
    setVisibleEntities(ids, options = {}) { return this._industrial?.setVisibleEntities(ids, options) || false; }
    /** @param {string} ref @param {boolean} visible @param {{owner?: string}} [options] */
    setEntityVisible(ref, visible, options = {}) { return this._industrial?.setEntityVisible(ref, visible, options) || false; }
    getVisibilityState() { return this._industrial?.getVisibilityState() || null; }
    /** @param {string} owner */
    restoreVisibility(owner) { return this._industrial?.restoreVisibility(owner) || false; }

    hide() { this._industrial?.releaseFollow(); return super.hide(); }

    followEntity(id, options = {}) {
        const entityId = normalizeText(id);
        if (!this.entities.has(entityId)) return false;
        if (this._industrial && this.entities.get(entityId).type === 'device') return false;
        if (this._industrial && !this.selectEntity(entityId)) return false;
        this._runtimeFollow = null;
        this.config.follow = deepMerge(this.config.follow || {}, {
            ...options,
            enabled: true,
            entityId
        });
        this.emit('followChange', { enabled: true, entityId });
        return true;
    }

    unfollowEntity() {
        this._industrial?.releaseFollow();
        this._runtimeFollow = null;
        const previous = this.config.follow?.entityId || '';
        this.config.follow = {
            ...(this.config.follow || {}),
            enabled: false,
            entityId: ''
        };
        this.emit('followChange', { enabled: false, entityId: previous });
        return true;
    }

    // 二维控制器临时接管相机，不把运行选择写进可保存的 follow 配置。
    beginRuntimeFollow(owner, id) {
        const entityId = normalizeText(id);
        if (!owner || !this.entities.has(entityId)) return { success: false, message: '请选择已有跟踪实体' };
        if (this._industrial && this.entities.get(entityId).type === 'device') return { success: false, message: '固定装置不提供移动跟随' };
        if (this._runtimeFollow && this._runtimeFollow.owner !== owner) return { success: false, message: '跟随由其它控制器占用，请先释放' };
        if (this._industrial && !this.selectEntity(entityId)) return { success: false, message: '当前筛选已隐藏该实体' };
        this._runtimeFollow = { owner, entityId };
        this.emit('followChange', { enabled: true, entityId, runtime: true });
        return true;
    }

    releaseRuntimeFollow(owner) {
        if (!this._runtimeFollow) return true;
        if (this._runtimeFollow.owner !== owner) return { success: false, message: '跟随由其它控制器占用' };
        this._industrial?.releaseFollow();
        this._runtimeFollow = null;
        const follow = this.config.follow || {};
        this.emit('followChange', { enabled: follow.enabled === true, entityId: follow.entityId || '', runtime: true });
        return true;
    }

    getRuntimeFollowState() {
        const follow = this._runtimeFollow || this.config.follow || {};
        const active = !!this._runtimeFollow || follow.enabled === true;
        return { owner: this._runtimeFollow?.owner || null, entityId: active ? follow.entityId : null };
    }

    focusEntity(id, options = {}) {
        const record = this.entities.get(normalizeText(id));
        if (!record) return false;

        if (this._industrial) {
            if (!this._industrial.isEntityVisible(record.id)) return false;
            const distance = record.type === 'device' ? Math.max(100, ...(record.raw.size || [])) * 1.8 : 105;
            const offset = new THREE.Vector3().fromArray(options.offset || [-distance * 0.6, distance * 0.8, -distance]);
            this._industrial.focus(record.currentPosition, offset);
            this.emit('entityFocus', { id: record.id, entity: toPlainEntity(record) }); return true;
        }

        const camera = this.scene?.camera?.instance;
        const controls = this.scene?.controls?.instance;
        if (!camera) return false;

        const offset = new THREE.Vector3().fromArray(ensureVector3(options.offset, this.config.follow?.offset || [0, 12, 28]));
        const target = record.currentPosition.clone();
        camera.position.copy(target).add(offset);
        if (controls?.target) {
            controls.target.copy(target);
            controls.update?.();
        } else {
            camera.lookAt(target);
        }

        this.emit('entityFocus', {
            id: record.id,
            entity: toPlainEntity(record)
        });
        return true;
    }

    selectEntity(id, options = {}) {
        const entityId = normalizeText(id);
        const record = this.entities.get(entityId);
        if (!record) return false;
        if (this._industrial && !this._industrial.isEntityVisible(entityId)) return false;

        if (this.selectedEntityId && this.selectedEntityId !== entityId) {
            const previous = this.entities.get(this.selectedEntityId);
            if (previous) this._setEntitySelected(previous, false);
        }

        this.selectedEntityId = entityId;
        this._setEntitySelected(record, true);

        if (options.follow === true) {
            this.followEntity(entityId);
        }

        if (options.emit !== false) {
            this.emit('entitySelected', {
                id: entityId,
                entity: toPlainEntity(record)
            });
        }

        return true;
    }

    clearSelection() {
        if (!this.selectedEntityId) return true;
        const record = this.entities.get(this.selectedEntityId);
        if (record) this._setEntitySelected(record, false);
        this.selectedEntityId = '';
        this.emit('entitySelected', { id: '', entity: null });
        return true;
    }

    getEntity(id) {
        return toPlainEntity(this.entities.get(normalizeText(id)));
    }

    getSelectedEntity() {
        return this.getEntity(this.selectedEntityId);
    }

    getAllEntities() {
        return Array.from(this.entities.values()).map(toPlainEntity).filter(Boolean);
    }

    getInteractiveObjects() {
        if (this._industrial) return this._industrial.getInteractiveObjects();
        if (this.config.interaction?.clickable === false && this.config.interaction?.hoverable === false) return [];
        return this.interactiveObjects;
    }

    _createCoordinateTransformer() {
        const coordinateSystem = normalizeCoordinateSystem(this.config.coordinateSystem);
        return createTrafficGeoCoordinateTransformer({
            mode: 'geo',
            originLngLatAlt: coordinateSystem.originLngLatAlt,
            fitting: {
                method: coordinateSystem.fitMethod,
                controlPoints: coordinateSystem.controlPoints
            }
        });
    }

    _normalizeEntity(raw, index = 0, historical = false) {
        if (this._industrial) return this._industrial.normalize(raw, historical);
        const source = raw && typeof raw === 'object' ? raw : {};
        const id = normalizeText(
            pickByAliases(source, ['id', 'entityId', 'deviceId', 'vehicleId', 'droneId', 'code']),
            `entity_${index + 1}`
        );
        if (!id) return null;

        const type = normalizeType(pickByAliases(source, ['type', 'entityType', 'category', 'kind'], 'vehicle'));
        const typeConfig = this._getTypeConfig(type);
        const previousLive = this._liveEntities.get(id);
        const previousRecord = historical ? undefined : previousLive ? { targetPosition: { toArray: () => previousLive.position }, targetYaw: previousLive.rotation.yaw } : this.entities.get(id);
        if (!historical) this._ensureAutoGeoOrigin(source);
        const position = historical ? [source.position.x, source.position.y, source.position.z] : resolvePosition(source, this.config, this.transformer);
        const rotation = normalizeRotation(source, position, previousRecord, this.config);
        const name = normalizeText(pickByAliases(source, ['name', 'title', 'label', 'deviceName'], id), id);
        const visible = normalizeBoolean(pickByAliases(source, ['visible', 'enabled', 'show'], true), true);
        const scale = Math.max(0.01, clampNumber(source.scale ?? typeConfig.scale, typeConfig.scale || 1));
        const color = normalizeColorValue(source.color ?? typeConfig.color, typeConfig.color);

        return {
            id,
            type,
            name,
            position,
            rotation,
            visible,
            scale,
            color,
            raw: source,
            data: source.data && typeof source.data === 'object' ? source.data : {},
            lastDataAt: Date.now()
        };
    }

    _getTypeConfig(type) {
        const typeConfig = this.config.entityTypes?.[type] || this.config.entityTypes?.vehicle || {};
        return {
            color: '#38bdf8',
            scale: 1,
            forwardAxis: this.config.orientation?.forwardAxis || 'z+',
            ...typeConfig
        };
    }

    _ensureAutoGeoOrigin(source) {
        const coordinateSystem = normalizeCoordinateSystem(this.config.coordinateSystem);
        if (coordinateSystem.mode === 'local') return;
        if (coordinateSystem.mode === 'auto' && extractLocalPosition(source)) return;
        if (!looksUnsetOrigin(coordinateSystem.originLngLatAlt)) return;
        if (coordinateSystem.fitMethod !== GEO_FIT_METHODS.NONE && coordinateSystem.controlPoints.length > 0) return;

        const geo = extractGeoPosition(source, coordinateSystem.mode);
        if (!geo) return;

        this.config.coordinateSystem = deepMerge(this.config.coordinateSystem || {}, {
            originLngLatAlt: geo,
            origin: geo
        });
        this.transformer = this._createCoordinateTransformer();
    }

    _createEntityRecord(entity, options = {}) {
        const group = new THREE.Group();
        group.name = `realtime_entity_${entity.id}`;
        group.position.fromArray(entity.position);
        group.visible = entity.visible;

        const record = {
            id: entity.id,
            type: entity.type,
            name: entity.name,
            raw: entity.raw,
            data: entity.data,
            group,
            visualRoot: null,
            labelSprite: null,
            infoSprite: null,
            selectionRing: null,
            instanceIndex: -1,
            selected: false,
            hovered: false,
            labelText: '',
            infoText: '',
            currentPosition: new THREE.Vector3().fromArray(entity.position),
            startPosition: new THREE.Vector3().fromArray(entity.position),
            targetPosition: new THREE.Vector3().fromArray(entity.position),
            startYaw: entity.rotation.yaw,
            targetYaw: entity.rotation.yaw,
            currentYaw: entity.rotation.yaw,
            startPitch: entity.rotation.pitch,
            targetPitch: entity.rotation.pitch,
            currentPitch: entity.rotation.pitch,
            startRoll: entity.rotation.roll,
            targetRoll: entity.rotation.roll,
            currentRoll: entity.rotation.roll,
            animationStart: Date.now(),
            animationDuration: 0,
            visible: entity.visible,
            stale: false,
            lastDataAt: entity.lastDataAt,
            scale: entity.scale,
            color: entity.color
        };

        this._createSelectionRing(record);
        this._syncEntitySprites(record);
        this._applyEntityTransform(record, options.immediate ? 1 : 0);

        this.root.add(group);
        this.entities.set(record.id, record);
        return record;
    }

    _updateEntityRecord(record, entity, options = {}) {
        const currentPosition = record.group.position.clone();
        const now = Date.now();
        const duration = options.immediate || this.config.animation?.enabled === false
            ? 0
            : Math.max(0, clampNumber(options.duration, clampNumber(this.config.animation?.duration, 900)));

        record.type = entity.type;
        record.name = entity.name;
        record.raw = entity.raw;
        record.data = entity.data;
        record.visible = entity.visible;
        record.lastDataAt = entity.lastDataAt;
        record.stale = false;

        record.color = entity.color;
        record.scale = entity.scale;

        record.startPosition.copy(currentPosition);
        record.targetPosition.fromArray(entity.position);
        record.animationStart = now;
        record.animationDuration = duration;
        record.startYaw = record.currentYaw;
        record.targetYaw = entity.rotation.yaw;
        record.startPitch = record.currentPitch;
        record.targetPitch = entity.rotation.pitch;
        record.startRoll = record.currentRoll;
        record.targetRoll = entity.rotation.roll;

        if (duration <= 0) {
            record.currentPosition.copy(record.targetPosition);
            record.currentYaw = record.targetYaw;
            record.currentPitch = record.targetPitch;
            record.currentRoll = record.targetRoll;
            this._applyEntityTransform(record, 1);
        }

        this._syncEntitySprites(record);
        record.group.visible = record.visible;
        this._refreshInstance(record);
    }

    _removeEntity(id) {
        const record = this.entities.get(id);
        if (!record) return;
        this._disposeEntityRecord(record);
        this.entities.delete(id);
        if (this._runtimeFollow?.entityId === id) this._runtimeFollow = null;
        if (this.selectedEntityId === id) this.selectedEntityId = '';
    }

    _disposeEntityRecord(record) {
        if (this._industrial) { this._industrial.remove(record); return; }
        if (!record) return;
        if (record.group?.parent) record.group.parent.remove(record.group);
        disposeObject3D(record.group);
    }

    async _rebuildInstancedModel() {
        const token = this._modelLoadToken + 1;
        this._modelLoadToken = token;

        const modelConfig = this.config.model || {};
        const url = normalizeText(modelConfig.url);
        const fitSize = Math.max(0.01, clampNumber(modelConfig.fitSize, 1.8));
        const sourceMeshes = await this._extractSourceMeshes(url, fitSize);
        if (token !== this._modelLoadToken) return;

        this._disposeInstancedEntries();
        const maxEntities = Math.max(1, Math.floor(clampNumber(this.config.maxEntities, 500)));
        sourceMeshes.forEach((source, index) => {
            const geometry = source.geometry.clone();
            const material = cloneInstancedMaterial(source.material);
            const mesh = new THREE.InstancedMesh(geometry, material, maxEntities);
            mesh.name = `realtime_entity_model_${index}`;
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.userData.eventEmitter = this.eventEmitter;
            mesh.userData[ENTITY_ID_KEY] = true;
            mesh.userData.__w3dRealtimeEntityIds = [];
            this.instanceRoot.add(mesh);
            this.instancedEntries.push({ mesh });
        });

        this._syncEntityOrder();
        this._refreshAllInstances();
        this._rebuildInteractiveObjects();
        this.scene?.eventSystem?.invalidateInteractiveCache?.();
        this.emit('modelReady', {
            url,
            meshCount: this.instancedEntries.length
        });
    }

    async _extractSourceMeshes(url, fitSize) {
        const cacheKey = `${url || '__fallback__'}::${fitSize}`;
        if (this.modelMeshCache.has(cacheKey)) {
            return this.modelMeshCache.get(cacheKey);
        }

        let sceneObject = null;
        if (url) {
            try {
                const loaded = await this.modelLoader.load(url);
                sceneObject = loaded?.scene || null;
            } catch (error) {
                this.emit('modelError', {
                    url,
                    message: error?.message || String(error),
                    error
                });
            }
        }

        const sourceMeshes = sceneObject
            ? this._extractNormalizedModelMeshes(sceneObject, fitSize)
            : this._createFallbackSourceMeshes(fitSize);
        this.modelMeshCache.set(cacheKey, sourceMeshes);
        return sourceMeshes;
    }

    _extractNormalizedModelMeshes(sceneObject, fitSize) {
        sceneObject.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(sceneObject);
        if (!Number.isFinite(bounds.min.x) || !Number.isFinite(bounds.max.x)) {
            return this._createFallbackSourceMeshes(fitSize);
        }

        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        bounds.getCenter(center);
        bounds.getSize(size);
        const maxDimension = Math.max(size.x, size.y, size.z);
        const scale = maxDimension > 0 ? fitSize / maxDimension : 1;
        const normalizeMatrix = new THREE.Matrix4()
            .makeTranslation(-center.x, -bounds.min.y, -center.z)
            .premultiply(new THREE.Matrix4().makeScale(scale, scale, scale));
        const meshes = [];

        sceneObject.traverse((child) => {
            if (!child?.isMesh || !child.geometry || !child.material) return;
            const geometry = child.geometry.clone();
            geometry.applyMatrix4(child.matrixWorld);
            geometry.applyMatrix4(normalizeMatrix);
            meshes.push({
                geometry,
                material: child.material
            });
        });

        return meshes.length ? meshes : this._createFallbackSourceMeshes(fitSize);
    }

    _createFallbackSourceMeshes(fitSize) {
        const geometry = new THREE.BoxGeometry(0.8, 0.35, 1.2);
        geometry.translate(0, 0.175, 0);
        geometry.scale(fitSize, fitSize, fitSize);
        const material = new THREE.MeshStandardMaterial({
            color: '#38bdf8',
            metalness: 0.15,
            roughness: 0.45
        });
        return [{ geometry, material }];
    }

    _disposeInstancedEntries() {
        this.instancedEntries.forEach((entry) => {
            const mesh = entry.mesh;
            if (mesh?.parent) mesh.parent.remove(mesh);
            mesh?.geometry?.dispose?.();
            disposeMaterial(mesh?.material);
        });
        this.instancedEntries = [];
        this.interactiveObjects = [];
    }

    _syncEntityOrder() {
        const maxEntities = Math.max(1, Math.floor(clampNumber(this.config.maxEntities, 500)));
        this.entityOrder = Array.from(this.entities.values()).slice(0, maxEntities);
        this.entities.forEach((record) => {
            record.instanceIndex = -1;
        });
        this.entityOrder.forEach((record, index) => {
            record.instanceIndex = index;
        });

        const ids = this.entityOrder.map((record) => record.id);
        this.instancedEntries.forEach((entry) => {
            entry.mesh.count = ids.length;
            entry.mesh.userData.__w3dRealtimeEntityIds = ids;
        });
    }

    _refreshAllInstances() {
        this.entityOrder.forEach((record) => this._refreshInstance(record, false));
        this.instancedEntries.forEach((entry) => {
            entry.mesh.instanceMatrix.needsUpdate = true;
            if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
        });
    }

    _refreshInstance(record, markNeedsUpdate = true) {
        if (this._industrial) { this._industrial.apply(record); return; }
        if (!record || record.instanceIndex < 0 || this.instancedEntries.length === 0) return;

        const modelConfig = this.config.model || {};
        const typeConfig = this._getTypeConfig(record.type);
        const yawOffset = getForwardAxisYawOffset(typeConfig.forwardAxis || this.config.orientation?.forwardAxis);
        const modelRotation = ensureVector3(modelConfig.rotation, [0, 0, 0]);
        const modelOffset = ensureVector3(modelConfig.offset, [0, 0, 0]);
        const modelScale = Math.max(0.001, clampNumber(modelConfig.scale, 1));
        const stateScale = record.hovered ? 1.08 : 1;
        const selectedScale = record.selected ? 1.12 : 1;
        const visible = record.visible !== false && !(record.stale && this.config.stale?.hideOnTimeout === true);
        const scale = visible ? Math.max(0.001, record.scale * modelScale * stateScale * selectedScale) : 0.000001;

        this._modelOffset.fromArray(modelOffset);
        this._modelEuler.set(
            record.currentPitch + modelRotation[0],
            record.currentYaw + yawOffset + modelRotation[1],
            record.currentRoll + modelRotation[2]
        );
        this._dummy.position.copy(record.currentPosition).add(this._modelOffset);
        this._dummy.rotation.copy(this._modelEuler);
        this._dummy.scale.setScalar(scale);
        this._dummy.updateMatrix();

        const colorValue = record.selected
            ? '#38bdf8'
            : (record.hovered ? record.color : (modelConfig.tintByEntity ? record.color : '#ffffff'));
        this._color.copy(createColor(colorValue, '#ffffff'));

        this.instancedEntries.forEach((entry) => {
            entry.mesh.setMatrixAt(record.instanceIndex, this._dummy.matrix);
            entry.mesh.setColorAt(record.instanceIndex, this._color);
            if (markNeedsUpdate) {
                entry.mesh.instanceMatrix.needsUpdate = true;
                if (entry.mesh.instanceColor) entry.mesh.instanceColor.needsUpdate = true;
            }
        });
    }

    _createSelectionRing(record) {
        if (this._industrial) return;
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.95, 1.1, 48),
            new THREE.MeshBasicMaterial({
                color: '#38bdf8',
                transparent: true,
                opacity: 0.75,
                side: THREE.DoubleSide,
                depthWrite: false
            })
        );
        ring.name = `selection_${record.id}`;
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        ring.visible = false;
        record.selectionRing = ring;
        record.group.add(ring);
    }

    _decorateInteractiveObject(object) {
        if (!object?.isMesh) return;
        object.userData.eventEmitter = this.eventEmitter;
        object.userData[ENTITY_ID_KEY] = true;
    }

    _rebuildInteractiveObjects() {
        if (this._industrial) { this._industrial.invalidatePicking(); return; }
        this.interactiveObjects = this.instancedEntries.map((entry) => entry.mesh).filter(Boolean);
    }

    _syncEntitySprites(record) {
        if (this._industrial) return;
        this._syncLabelSprite(record);
        this._syncInfoSprite(record);
    }

    _syncLabelSprite(record) {
        const labelConfig = this.config.label || {};
        if (labelConfig.enabled === false) {
            if (record.labelSprite) record.labelSprite.visible = false;
            return;
        }

        const text = formatTemplate(labelConfig.template || '{name}', record);
        if (record.labelSprite && record.labelText === text) {
            record.labelSprite.visible = true;
            record.labelSprite.position.fromArray(ensureVector3(labelConfig.offset, [0, 2.1, 0]));
            return;
        }

        if (record.labelSprite) {
            record.group.remove(record.labelSprite);
            disposeObject3D(record.labelSprite);
        }

        const sprite = createTextSprite(text, labelConfig);
        if (!sprite) return;
        sprite.name = `label_${record.id}`;
        sprite.position.fromArray(ensureVector3(labelConfig.offset, [0, 2.1, 0]));
        record.labelSprite = sprite;
        record.labelText = text;
        record.group.add(sprite);
    }

    _syncInfoSprite(record) {
        const infoConfig = this.config.info || {};
        if (infoConfig.enabled === false) {
            if (record.infoSprite) record.infoSprite.visible = false;
            return;
        }

        const text = formatTemplate(infoConfig.template || '{name}', record);
        const shouldShow = this.selectedEntityId === record.id;
        if (record.infoSprite && record.infoText === text) {
            record.infoSprite.visible = shouldShow;
            record.infoSprite.position.fromArray(ensureVector3(infoConfig.offset, [0, 3.4, 0]));
            return;
        }

        if (record.infoSprite) {
            record.group.remove(record.infoSprite);
            disposeObject3D(record.infoSprite);
        }

        const sprite = createTextSprite(text, infoConfig);
        if (!sprite) return;
        sprite.name = `info_${record.id}`;
        sprite.position.fromArray(ensureVector3(infoConfig.offset, [0, 3.4, 0]));
        sprite.visible = shouldShow;
        record.infoSprite = sprite;
        record.infoText = text;
        record.group.add(sprite);
    }

    _setEntitySelected(record, selected) {
        if (!record) return;
        record.selected = selected;
        if (record.selectionRing) record.selectionRing.visible = selected;
        if (record.infoSprite) record.infoSprite.visible = selected && this.config.info?.enabled !== false;
        this._refreshInstance(record);
    }

    _setEntityHovered(record, hovered) {
        if (!record || this.config.interaction?.hoverable === false) return;
        record.hovered = hovered;
        this._refreshInstance(record);
    }

    _updateEntityAnimation(record, now = Date.now()) {
        if (!record) return;

        if (record.animationDuration <= 0) {
            record.currentPosition.copy(record.targetPosition);
            record.currentYaw = record.targetYaw;
            record.currentPitch = record.targetPitch;
            record.currentRoll = record.targetRoll;
            this._applyEntityTransform(record, 1);
            return;
        }

        const progress = (now - record.animationStart) / record.animationDuration;
        const t = easeValue(progress, this.config.animation?.easing || 'smoothstep');

        record.currentPosition.lerpVectors(record.startPosition, record.targetPosition, t);
        record.currentYaw = shortestAngleLerp(record.startYaw, record.targetYaw, t);
        record.currentPitch = THREE.MathUtils.lerp(record.startPitch, record.targetPitch, t);
        record.currentRoll = THREE.MathUtils.lerp(record.startRoll, record.targetRoll, t);
        this._applyEntityTransform(record, t);

        if (progress >= 1) {
            record.animationDuration = 0;
            record.currentPosition.copy(record.targetPosition);
            record.currentYaw = record.targetYaw;
            record.currentPitch = record.targetPitch;
            record.currentRoll = record.targetRoll;
            this._applyEntityTransform(record, 1);
        }
    }

    _applyEntityTransform(record) {
        if (this._industrial) { this._industrial.apply(record); return; }
        record.group.position.copy(record.currentPosition);
        record.group.rotation.set(0, 0, 0);
        this._refreshInstance(record);
    }

    _updateStaleState(record, now = Date.now()) {
        const staleConfig = this.config.stale || {};
        const timeout = clampNumber(staleConfig.timeout, 0);
        if (timeout <= 0) return;

        const stale = now - record.lastDataAt > timeout;
        if (stale === record.stale) return;

        record.stale = stale;
        if (staleConfig.hideOnTimeout === true) {
            record.group.visible = !stale && record.visible;
            this._refreshInstance(record);
        }

        if (stale) {
            this.emit('entityStale', {
                id: record.id,
                entity: toPlainEntity(record)
            });
        }
    }

    _updateFollowCamera() {
        const follow = this._runtimeFollow ? { ...this.config.follow, enabled: true, entityId: this._runtimeFollow.entityId } : this.config.follow || {};
        if (follow.enabled !== true || !follow.entityId) return;

        const record = this.entities.get(follow.entityId);
        const camera = this.scene?.camera?.instance;
        if (!record || !camera) return;

        const controls = this.scene?.controls?.instance;
        const offset = new THREE.Vector3().fromArray(ensureVector3(follow.offset, [0, 12, 28]));
        const targetPosition = record.currentPosition;
        const desiredCamera = targetPosition.clone().add(offset);
        const smooth = Math.max(0.01, Math.min(1, clampNumber(follow.smooth, 0.14)));

        camera.position.lerp(desiredCamera, smooth);
        if (controls?.target) {
            controls.target.lerp(targetPosition, smooth);
            controls.update?.();
        } else {
            camera.lookAt(targetPosition);
        }
    }

    _resolveEntityId(eventDataOrObject) {
        const object = eventDataOrObject?.object || eventDataOrObject;
        const instanceId = eventDataOrObject?.instanceId ?? eventDataOrObject?.intersect?.instanceId;
        if (object?.userData?.__w3dRealtimeEntityIds && Number.isInteger(instanceId)) {
            return object.userData.__w3dRealtimeEntityIds[instanceId] || '';
        }

        let current = object;
        while (current) {
            const id = current.userData?.[ENTITY_ID_KEY];
            if (typeof id === 'string') return id;
            current = current.parent;
        }
        return '';
    }

    _handleClick(eventData) {
        if (this.config.interaction?.clickable === false) return;
        const area = eventData?.object?.userData?.clusterArea;
        if (this._industrial && area) {
            const position = new THREE.Vector3().copy(eventData.object.userData.clusterPosition);
            this._industrial.focus(position, new THREE.Vector3(-110, 150, -140));
            this.emit('clusterExpanded', { area }); return;
        }
        const id = this._resolveEntityId(eventData);
        if (!id) return;
        this.selectEntity(id);
        this.emit('entityClick', {
            id,
            entity: this.getEntity(id),
            event: eventData
        });
    }

    _handleMouseEnter(eventData) {
        if (this.config.interaction?.hoverable === false) return;
        const id = this._resolveEntityId(eventData);
        if (!id || id === this.hoveredEntityId) return;
        if (this.hoveredEntityId) {
            this._setEntityHovered(this.entities.get(this.hoveredEntityId), false);
        }
        this.hoveredEntityId = id;
        const record = this.entities.get(id);
        this._setEntityHovered(record, true);
        this.emit('entityEnter', { id, entity: toPlainEntity(record), event: eventData });
    }

    _handleMouseLeave(eventData) {
        const id = this._resolveEntityId(eventData) || this.hoveredEntityId;
        if (!id) return;
        const record = this.entities.get(id);
        this._setEntityHovered(record, false);
        if (this.hoveredEntityId === id) this.hoveredEntityId = '';
        this.emit('entityLeave', { id, entity: toPlainEntity(record), event: eventData });
    }

    _restartPolling() {
        if (this._industrial) { this._stopPolling(); return; }
        this._stopPolling();
        const source = this.config.source || {};
        if (source.mode !== 'polling' || !source.url) return;

        const interval = Math.max(250, clampNumber(source.interval, 1000));
        this._fetchPollingData();
        this.pollingTimer = window.setInterval(() => {
            this._fetchPollingData();
        }, interval);
    }

    _stopPolling() {
        if (this.pollingTimer) {
            window.clearInterval(this.pollingTimer);
            this.pollingTimer = null;
        }

        if (this.pollingAbortController) {
            this.pollingAbortController.abort();
            this.pollingAbortController = null;
        }
    }

    async _fetchPollingData() {
        const source = this.config.source || {};
        if (!source.url || typeof fetch !== 'function') return;

        try {
            if (this.pollingAbortController) this.pollingAbortController.abort();
            this.pollingAbortController = new AbortController();
            const response = await fetch(source.url, {
                signal: this.pollingAbortController.signal,
                headers: source.headers && typeof source.headers === 'object' ? source.headers : undefined
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            this.updateData(data, {
                replace: source.replace === true,
                duration: this.config.animation?.duration
            });
        } catch (error) {
            if (error?.name === 'AbortError') return;
            this.emit('dataError', {
                message: error?.message || String(error),
                error
            });
        }
    }
}

export default RealtimeEntityTracker;
