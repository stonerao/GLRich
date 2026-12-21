const DEFAULT_INDEXED_DB_CONFIG = Object.freeze({
    enabled: false,
    dbName: 'W3DCache',
    storeName: 'resources',
    debug: false,
    version: 1,
    cacheTypes: ['model']
});

const normalizeStringList = (value) => {
    const list = Array.isArray(value) ? value : [];
    return [...new Set(list.map((item) => String(item || '').trim()).filter(Boolean))];
};

const normalizeIndexedDBConfig = (value = {}) => {
    const config = value && typeof value === 'object' ? value : {};
    const cacheTypes = normalizeStringList(config.cacheTypes);

    return {
        ...DEFAULT_INDEXED_DB_CONFIG,
        ...config,
        enabled: config.enabled === true,
        debug: config.debug === true,
        version: Number(config.version) || DEFAULT_INDEXED_DB_CONFIG.version,
        cacheTypes: cacheTypes.length ? cacheTypes : [...DEFAULT_INDEXED_DB_CONFIG.cacheTypes]
    };
};


const cloneJsonSafe = (value, fallback = null) => {
    try {
        if (value === undefined) return fallback;
        return JSON.parse(JSON.stringify(value));
    } catch {
        return fallback;
    }
};

/** 工程只保存工业静态配置，运行会话、时钟和渲染句柄由宿主持有。 */
const normalizeBusinessRuntime = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'object' || Array.isArray(value)) {
        throw new TypeError('businessRuntime 必须是静态配置对象');
    }
    const schemaVersion = value.schemaVersion ?? 1;
    if (schemaVersion !== 1) {
        throw new Error(`不支持 businessRuntime 配置版本：${schemaVersion}`);
    }

    const copy = (input) => JSON.parse(JSON.stringify(input));
    const list = (input) => Array.isArray(input) ? copy(input) : [];
    const record = (input) => input && typeof input === 'object' && !Array.isArray(input) ? copy(input) : {};
    const positive = (input, fallback) => Number.isFinite(input) && input > 0 ? input : fallback;
    const operations = value.timeDomains?.operations || {};
    const production = value.timeDomains?.production || {};
    const rates = Array.isArray(operations.rates)
        ? [...new Set(operations.rates.filter((rate) => Number.isFinite(rate) && rate > 0))]
        : [];
    const defaults = value.defaults || {};
    const businessScenarios = ['normal', 'dissolve', 'rawmaterial', 'decompose', 'storage', 'missing', 'maintenance'];
    const normalized = {
        schemaVersion: 1,
        enabled: value.enabled === true,
        ...(typeof value.profile === 'string' ? { profile: value.profile } : {}),
        ...(typeof value.configVersion === 'string' ? { configVersion: value.configVersion } : {}),
        businessTimeZone: typeof value.businessTimeZone === 'string' && value.businessTimeZone
            ? value.businessTimeZone : 'Asia/Shanghai',
        timeDomains: {
            operations: {
                durationSeconds: positive(operations.durationSeconds, 900),
                rates: rates.length ? rates : [1, 5, 20]
            },
            production: { durationSeconds: positive(production.durationSeconds, 120) }
        },
        defaults: {
            operationsScenario: ['normal', 'incident'].includes(defaults.operationsScenario)
                ? defaults.operationsScenario : 'incident',
            businessScenario: businessScenarios.includes(defaults.businessScenario)
                ? defaults.businessScenario : 'dissolve'
        },
        objects: list(value.objects),
        routes: list(value.routes),
        processes: list(value.processes),
        rules: record(value.rules),
        dataSources: list(value.dataSources)
    };
    if (value.assetManifest !== undefined && value.assetManifest !== null) {
        if (value.assetManifest.version !== 1) {
            throw new Error(`不支持工业资源清单版本：${value.assetManifest.version}`);
        }
        return {
            ...normalized,
            assetManifest: {
                version: 1,
                assets: list(value.assetManifest.assets).map((asset) => ({
                    ref: asset.ref,
                    kind: asset.kind,
                    sha256: asset.sha256,
                    ...Object.fromEntries(['url', 'resourceId', 'modelId', 'nodePath']
                        .filter((key) => typeof asset[key] === 'string')
                        .map((key) => [key, asset[key]]))
                }))
            }
        };
    }
    return normalized;
};

const normalizeEventForStore = (event = {}) => ({
    id: event.id,
    type: event.type,
    enabled: event.enabled !== undefined ? event.enabled : true,
    handlerType: event.handlerType || 'code',
    handler: event.handler || '',
    methodCallConfig: event.methodCallConfig
        ? {
            targetComponentId: event.methodCallConfig.targetComponentId || '',
            methodName: event.methodCallConfig.methodName || '',
            parameters: Array.isArray(event.methodCallConfig.parameters)
                ? event.methodCallConfig.parameters.map((param) => ({
                    key: param?.key ?? '',
                    value: param?.value ?? ''
                }))
                : []
        }
        : null,
    blueprint: event.blueprint ? cloneJsonSafe(event.blueprint, null) : null,
    blueprintTriggerNodeId: event.blueprintTriggerNodeId || '',
    targetFilter: event.targetFilter ? cloneJsonSafe(event.targetFilter, null) : null,
    description: event.description || '',
    createdAt: event.createdAt || Date.now()
});


/**
 * 迁移/规范化项目数据，保证反序列化阶段字段齐全
 * @param {Object} raw - 原始项目数据
 */
const migrateProjectData = (raw) => {
    const data = raw && typeof raw === 'object' ? raw : {};

    // v1：历史存档可能没有 schemaVersion
    const schemaVersion = Number.isFinite(Number(data.schemaVersion))
        ? Number(data.schemaVersion)
        : 1;

    // 兼容：部分存档可能使用 sceneConfig 命名
    const scene = {
        ...(data.scene || data.sceneConfig || {})
    };
    scene.indexedDB = normalizeIndexedDBConfig(scene.indexedDB);

    const ui = data.ui && typeof data.ui === 'object' ? data.ui : {};

    // 兼容历史字段（根级 cameraViews/currentViewId）
    const migratedCameraViews = Array.isArray(ui.cameraViews)
        ? ui.cameraViews
        : (Array.isArray(data.cameraViews) ? data.cameraViews : []);

    const migratedCurrentCameraViewId = ui.currentCameraViewId
        ?? data.currentViewId
        ?? data.selectedViewId
        ?? null;
    // 迁移点位数据：从旧的 BuildingEditor 组件配置中提取，或从 ui.buildingPoints 中读取
    let migratedBuildingPoints = Array.isArray(ui.buildingPoints) ? ui.buildingPoints : [];

    // 如果 ui 中没有点位数据，尝试从组件配置中迁移
    if (migratedBuildingPoints.length === 0 && Array.isArray(data.components)) {
        const buildingEditorComponent = data.components.find(c => c.type === 'BuildingEditor');
        if (buildingEditorComponent?.config?.points) {
            migratedBuildingPoints = Array.isArray(buildingEditorComponent.config.points)
                ? buildingEditorComponent.config.points
                : [];
        }
    }

    return {
        schemaVersion,
        version: data.version || '1.0.0',
        name: data.name || '未命名项目',
        apiBaseUrl: data.apiBaseUrl || 'http://localhost:3000/',
        savedAt: data.savedAt,
        businessRuntime: normalizeBusinessRuntime(data.businessRuntime),
        scene,
        components: Array.isArray(data.components) ? data.components : [],
        ui: {
            ...ui,
            cameraViews: migratedCameraViews,
            currentCameraViewId: migratedCurrentCameraViewId,
            buildingPoints: migratedBuildingPoints,
            buildingPointCoordinateSystem: ui.buildingPointCoordinateSystem && typeof ui.buildingPointCoordinateSystem === 'object'
                ? ui.buildingPointCoordinateSystem
                : {
                    mode: 'xyz',
                    originLngLatAlt: [0, 0, 0],
                    axis: 'xEast_yUp_zNorth',
                    fitting: {
                        method: 'none',
                        controlPoints: []
                    }
                },
            bimRuntimePresets: Array.isArray(ui.bimRuntimePresets) ? ui.bimRuntimePresets : [],
            largeSceneGovernance: ui.largeSceneGovernance && typeof ui.largeSceneGovernance === 'object'
                ? ui.largeSceneGovernance
                : {}
        },
        variables: Array.isArray(data.variables)
            ? data.variables
            : (Array.isArray(data.sharedVariables) ? data.sharedVariables : []),
        dataSourceConfig: data.dataSourceConfig || null,
        trendState: data.trendState && typeof data.trendState === 'object' ? data.trendState : null,
        alarmRules: Array.isArray(data.alarmRules)
            ? data.alarmRules
            : (data.alarmRules && typeof data.alarmRules === 'object'
                ? data.alarmRules
                : [])
    };
};


export { normalizeStringList, normalizeIndexedDBConfig, normalizeBusinessRuntime, normalizeEventForStore, migrateProjectData };

export { DEFAULT_BIM_RUNTIME_STYLE, BIM_RUNTIME_STYLE_PRESETS, normalizeRuntimeStyle, normalizeRuntimeStyleOverrides, normalizeBimElement, normalizeBimBinding, validateBimBinding, parseBimMetadataText, mergeBimBindings, resolveBimElement, resolveBimElementByMesh, flattenBimProperties, getBimPropertyValue, setBimPropertyValue } from './bim.js';

export { getValueByPath, normalizeVisualTransformConfig, isVisualTransformEnabled, coerceValue, applyVisualDataTransform, applyLegacyDataTransform, applyDataSourceTransform, inferFieldOptions, inferValueType, getRowsInfo, collectFieldOptions, buildDataPathOptions, createVisualTransformPreview, DEFAULT_VISUAL_TRANSFORM_CONFIG, VISUAL_TRANSFORM_VERSION } from './data/transform.js';
export { COMPONENT_VISUAL_DATA_TEMPLATES, getVisualDataTemplates, getVisualDataTemplate, getVisualDataTemplateMapping, getVisualDataTemplateTargetOptions, pickTemplateSourceField, buildVisualTransformConfigFromTemplate } from './data/templates.js';
export { validateBindingPreview } from './data/validate.js';

export { createBindablePropertyCatalog } from './data/bindings.js';

export { COMPONENT_LIST_DATA_SAMPLES } from './data/samples.js';

export { createDataSourceTransformGuides } from './data/guides.js';

export { createDataAccessCatalog, COMPONENT_DATA_ACCESS_GUIDES, DATA_ACCESS_SOURCE_GROUPS } from './data/access.js';

export { PROTOCOL_OPTIONS, POINT_DATA_TYPES, hashString, createProtocolPoint, createProtocolConnection, normalizeProtocolPoint, normalizeProtocolConnection, executeTransform, generateSampleValue } from './data/protocols.js';

export { LOCATION_SIMULATOR_TEST_WS_URL, LOCATION_SIMULATOR_START_MESSAGE, createLocationSimulatorTransformFn, createLocationSimulatorSourcePatch } from './data/location.js';

export { EventType, EventCategory, eventMetadata, getEventMetadata, getAllEventTypes, getEventTypesByCategory, getAllCategories } from './events/types.js';

export { EVENT_MATERIAL_PROPERTIES } from './events/material.js';

export { MODELING_MODE, MODELING_COMPONENT_TYPES, MODELING_PRESETS, isModelingComponent, getModelingPreset, resolveModelingComponents } from './modeling.js';
