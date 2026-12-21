import { getW3DContractFieldsForType } from './contracts.js';

const INTERACTION_TRIGGER_MAP = {
    click: 'w3dClick',
    dblclick: 'w3dDblClick',
    mouseenter: 'w3dHover',
    mouseleave: 'w3dHoverOut'
};

const isPlainObjectLike = (value) => {
    if (!value || typeof value !== 'object') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null || Array.isArray(value);
};

export const toPlainRuntimeValue = (value, fallback = undefined, depth = 0, seen = new WeakSet()) => {
    if (value === null || value === undefined) return value;
    if (typeof value !== 'object') return value;
    if (depth > 5) return fallback;
    if (seen.has(value)) return fallback;
    if (!isPlainObjectLike(value)) return fallback;

    seen.add(value);

    if (Array.isArray(value)) {
        return value
            .slice(0, 200)
            .map((item) => toPlainRuntimeValue(item, fallback, depth + 1, seen))
            .filter((item) => item !== undefined);
    }

    const result = {};
    Object.entries(value).forEach(([key, item]) => {
        if (typeof item === 'function') return;
        const nextValue = toPlainRuntimeValue(item, fallback, depth + 1, seen);
        if (nextValue !== undefined) result[key] = nextValue;
    });
    return result;
};

const vectorToPlain = (value) => {
    if (!value || typeof value !== 'object') return undefined;
    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    if (![x, y, z].every(Number.isFinite)) return undefined;
    return { x, y, z };
};

const findUserDataValue = (object, keys = []) => {
    let current = object || null;
    let depth = 0;
    while (current && depth < 24) {
        const userData = current.userData || {};
        for (const key of keys) {
            if (userData[key] !== undefined) return userData[key];
        }
        current = current.parent || null;
        depth += 1;
    }
    return undefined;
};

const findSourceComponent = (eventData = {}, componentStore) => {
    const componentId = String(
        eventData?.current?.componentId
        || eventData?.modelTarget?.componentId
        || ''
    ).trim();
    if (componentId) {
        const matched = componentStore.getComponentById(componentId);
        if (matched) return matched;
    }

    const emitter = findUserDataValue(eventData?.object, ['eventEmitter']);
    if (emitter) {
        const matched = componentStore.components.find((component) => (
            component?.instance?.eventEmitter === emitter
            || component?.instance === emitter
        ));
        if (matched) return matched;
    }

    return null;
};

const getFallbackName = (eventData = {}, component = null) => (
    eventData?.current?.name
    || eventData?.modelTarget?.meshName
    || eventData?.object?.name
    || component?.name
    || ''
);

const getComponentId = (component = null) => String(
    component?.id
    || component?.componentId
    || component?.config?.id
    || component?.name
    || ''
).trim();

const getComponentType = (component = null) => String(
    component?.type
    || component?.config?.type
    || component?.constructor?.name
    || ''
).trim();

const getComponentName = (component = null) => String(
    component?.name
    || component?.componentName
    || component?.config?.name
    || getComponentId(component)
    || ''
).trim();

const buildFallbackData = (eventData = {}, component = null) => {
    const id = String(
        findUserDataValue(eventData?.object, ['id', 'markerId', 'geoRegionId', 'cameraPointId'])
        || eventData?.current?.objectUuid
        || eventData?.modelTarget?.objectUuid
        || eventData?.object?.uuid
        || component?.id
        || ''
    );
    const name = String(getFallbackName(eventData, component) || id || '');
    return { id, name };
};

const extractBusinessData = (eventData = {}, component = null) => {
    const object = eventData?.object || null;
    const directData = findUserDataValue(object, [
        'businessData',
        'rawData',
        'properties',
        'featureProperties',
        'geoRegionProps',
        'cameraPoint',
        'point',
        'row',
        'record',
        'device',
        'vehicle',
        'customData',
        'data'
    ]);

    const plainDirect = toPlainRuntimeValue(directData);
    if (plainDirect && typeof plainDirect === 'object' && Object.keys(plainDirect).length > 0) {
        if (eventData?.current?.nodePath && !plainDirect.nodePath) {
            return {
                ...plainDirect,
                nodePath: eventData.current.nodePath
            };
        }
        return plainDirect;
    }

    const modelTarget = toPlainRuntimeValue(eventData?.modelTarget);
    if (modelTarget && typeof modelTarget === 'object' && Object.keys(modelTarget).length > 0) {
        return {
            ...buildFallbackData(eventData, component),
            ...modelTarget
        };
    }

    return buildFallbackData(eventData, component);
};

const inferTargetType = (eventData = {}, component = null, data = {}, meta = {}) => {
    const componentType = getComponentType(component);
    if (componentType === 'ModelLoader' || componentType === 'GaussianSplatLoader') return 'model-node';
    if (componentType === 'GeoJSONLoader') return 'geojson-feature';
    if (
        ['CameraPointManager', 'PointTypeMarkerManager', 'MarkPoint', 'Label3D', 'MarkArea', 'MarkLine']
            .includes(componentType)
    ) return 'point';
    if (
        ['TrafficRoadsideDeviceManager', 'DeviceExplodedView', 'MigrationLine', 'PathAnimation', 'MultiPathAnimation']
            .includes(componentType)
    ) return 'business-object';
    return String(meta.objectType || data.type || eventData?.object?.type || 'object');
};

const buildMeta = (eventData = {}, component = null) => {
    const current = eventData?.current || {};
    const point = vectorToPlain(eventData?.point);
    const data = extractBusinessData(eventData, component);
    const longitude = Number(data?.longitude ?? data?.lng ?? data?.lon);
    const latitude = Number(data?.latitude ?? data?.lat);

    return {
        targetName: current.name || eventData?.object?.name || '',
        meshName: current.meshName || eventData?.modelTarget?.meshName || eventData?.object?.name || '',
        nodePath: current.nodePath || eventData?.modelTarget?.nodePath || '',
        objectUuid: current.objectUuid || eventData?.modelTarget?.objectUuid || eventData?.object?.uuid || '',
        objectType: current.objectType || eventData?.modelTarget?.objectType || eventData?.object?.type || '',
        point,
        longitude: Number.isFinite(longitude) ? longitude : undefined,
        latitude: Number.isFinite(latitude) ? latitude : undefined,
        timestamp: Date.now()
    };
};

const buildComponentInfo = (component = null, meta = {}) => ({
    id: getComponentId(component) || meta.objectUuid || '',
    type: getComponentType(component),
    name: getComponentName(component)
});

const buildTargetInfo = (eventData = {}, component = null, data = {}, meta = {}) => {
    const id = String(
        data?.id
        || data?.regionId
        || data?.pointId
        || data?.markerId
        || data?.cameraPointId
        || meta.objectUuid
        || ''
    );
    const name = String(
        data?.name
        || data?.regionName
        || data?.title
        || meta.targetName
        || meta.meshName
        || id
        || ''
    );
    return {
        id,
        type: inferTargetType(eventData, component, data, meta),
        name,
        path: String(meta.nodePath || data?.nodePath || ''),
        uuid: String(meta.objectUuid || data?.objectUuid || ''),
        meshName: String(meta.meshName || data?.meshName || '')
    };
};

const applyContractFallbackFields = (data = {}, componentType = '') => {
    const fields = getW3DContractFieldsForType(componentType);
    const next = { ...data };
    fields.forEach((field) => {
        if (!field?.key || !field.key.startsWith('data.')) return;
        const parts = field.key.split('.').slice(1);
        if (parts.length !== 1) return;
        const key = parts[0];
        if (next[key] === undefined && field.sample !== undefined) {
            // Do not put sample data into real runtime events; only normalize common aliases.
            if (key === 'type') next[key] = next.type || '';
        }
    });
    return next;
};

export const buildW3DRuntimeEventPayload = (eventData = {}, eventType = '', componentStore) => {
    const trigger = INTERACTION_TRIGGER_MAP[eventType] || eventType;
    const component = findSourceComponent(eventData, componentStore);
    const meta = buildMeta(eventData, component);
    const baseComponentInfo = buildComponentInfo(component);
    const componentInfo = {
        ...baseComponentInfo,
        id: baseComponentInfo.id || meta.objectUuid || '',
        name: baseComponentInfo.name || meta.targetName || ''
    };
    const data = applyContractFallbackFields(extractBusinessData(eventData, component), componentInfo.type);
    const target = buildTargetInfo(eventData, component, data, meta);

    return {
        source: 'w3d',
        trigger,
        component: componentInfo,
        target,
        data,
        meta,
        componentId: componentInfo.id,
        componentType: componentInfo.type,
        componentName: componentInfo.name
    };
};

export const buildW3DComponentRuntimeEventPayload = (component = null, eventData = {}, trigger = '') => {
    const plainData = toPlainRuntimeValue(eventData, {});
    const data = plainData && typeof plainData === 'object'
        ? plainData
        : { value: plainData };
    const timestamp = Date.now();
    const componentInfo = buildComponentInfo(component);
    const target = {
        id: String(data?.id || componentInfo.id || ''),
        type: String(data?.type || 'component'),
        name: String(data?.name || componentInfo.name || ''),
        path: '',
        uuid: ''
    };

    return {
        source: 'w3d',
        trigger,
        component: componentInfo,
        target,
        data,
        meta: {
            timestamp
        },
        componentId: componentInfo.id,
        componentType: componentInfo.type,
        componentName: componentInfo.name
    };
};

export const isW3DRuntimeInteractionEvent = (eventType = '') => (
    Object.prototype.hasOwnProperty.call(INTERACTION_TRIGGER_MAP, eventType)
);
