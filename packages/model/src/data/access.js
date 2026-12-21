export const DATA_ACCESS_SOURCE_GROUPS = Object.freeze([
    { label: 'HTTP 请求', value: 'http' },
    { label: '文件引入', value: 'file' },
    { label: '数据库', value: 'db' }
]);
/** @type {Readonly<Record<string, {property?: string, propertyLabel?: string, method?: string, methodLabel?: string, formatHint: string, keywords: string[]}>>} */
export const COMPONENT_DATA_ACCESS_GUIDES = Object.freeze({
    Heatmap: {
        property: 'data',
        propertyLabel: '热力点位数据',
        formatHint: '数组，每项包含 x/z/value，可选 y、size、height、name',
        keywords: ['heat', 'value', 'count', 'score', 'point', 'points', 'position', 'x', 'y', 'z', 'lng', 'lat', 'height']
    },
    MigrationLine: {
        property: 'lines',
        propertyLabel: '线条列表',
        formatHint: '数组，每项包含 points:[{ x, y, z }]，至少两个点',
        keywords: ['line', 'lines', 'point', 'points', 'start', 'end', 'from', 'to', 'source', 'target']
    },
    AreaBlock: {
        property: 'areas',
        propertyLabel: '区域块列表',
        formatHint: '数组，每项包含 points:[{ x, y, z }]，至少三个点',
        keywords: ['area', 'areas', 'polygon', 'path', 'vertex', 'vertices', 'point', 'points']
    },
    Label3D: {
        property: 'labels',
        propertyLabel: '标签列表',
        formatHint: '数组，每项包含 label 和 position:{ x, y, z }',
        keywords: ['label', 'labels', 'text', 'name', 'position', 'point', 'x', 'y', 'z']
    },
    PointTypeMarkerManager: {
        property: 'points',
        propertyLabel: '点位数据',
        formatHint: '数组，每项包含 id/typeId/position:{ x, y, z }',
        keywords: ['point', 'points', 'position', 'type', 'typeid', 'x', 'y', 'z']
    },
    CameraPointManager: {
        property: 'points',
        propertyLabel: '摄像头点位数据',
        formatHint: '数组，每项包含 id/name、position:{ x, y, z }、videoUrl、videoFormat',
        keywords: ['camera', 'cameras', 'point', 'points', 'position', 'videoUrl', 'videoFormat', 'streamUrl', 'mp4', 'x', 'y', 'z']
    },
    TrafficRoadsideDeviceManager: {
        method: 'updateData',
        methodLabel: '更新设备位置',
        formatHint: '数组，每项包含 id 或 name，以及 x/y/z 坐标',
        keywords: ['device', 'devices', 'roadside', 'position', 'x', 'y', 'z', 'name', 'id']
    }
});


export function createDataAccessCatalog(getComponentType) {
const getCurrentComponentDataAccessGuide = (bindProperty = '') => {
    const componentType = getComponentType() || '';
    const guide = COMPONENT_DATA_ACCESS_GUIDES[componentType] || null;
    if (!guide) return null;
    if (bindProperty && guide.property && bindProperty !== guide.property) return null;
    if (bindProperty && !guide.property) return null;
    return guide;
};

const collectDataAccessFieldKeys = (access) => {
    const keys = new Set();
    const appendKey = (value) => {
        const normalized = String(value || '').trim().toLowerCase();
        if (normalized) keys.add(normalized);
    };

    (access?.outputFields || []).forEach((field) => {
        appendKey(field?.name);
        appendKey(field?.alias);
    });

    const sourceFields = access?.blueprintData?.outputStructure?.sourceFields;
    if (Array.isArray(sourceFields)) {
        sourceFields.forEach((field) => {
            appendKey(field?.sourceKey);
            appendKey(field?.resultKey);
        });
    }

    appendKey(access?.tableName);
    appendKey(access?.accessCode);
    appendKey(access?.accessName);
    return [...keys];
};

const getDataAccessCompatibilityInfo = (access, bindProperty = '') => {
    const guide = getCurrentComponentDataAccessGuide(bindProperty);
    if (!guide) {
        return { score: 0, recommended: false, matchedKeywords: [] };
    }

    const fieldKeys = collectDataAccessFieldKeys(access);
    const matchedKeywords = guide.keywords.filter((keyword) => {
        return fieldKeys.some((fieldKey) => fieldKey.includes(keyword));
    });

    let score = 0;
    if (String(access?.resultType || '').toLowerCase() === 'list') {
        score += 2;
    }
    if (matchedKeywords.length > 0) {
        score += Math.min(4, matchedKeywords.length);
    }
    if (String(access?.status ?? 1) === '1' || Number(access?.status ?? 1) === 1) {
        score += 1;
    }

    return {
        score,
        recommended: score >= 4,
        matchedKeywords
    };
};

const normalizeDataAccessSourceType = (access = {}) => {
    const sourceType = String(access?.sourceType || '').trim().toLowerCase();
    if (DATA_ACCESS_SOURCE_GROUPS.some((group) => group.value === sourceType)) return sourceType;
    if (access?.httpConfig) return 'http';
    if (access?.fileSourceId || access?.physicalTableName) return 'file';
    return 'db';
};

const getDataAccessSourceTypeLabelByType = (sourceType = 'db') => {
    return DATA_ACCESS_SOURCE_GROUPS.find((group) => group.value === sourceType)?.label || '数据接入';
};

const getDataAccessSourceTypeLabel = (access = {}) => {
    return getDataAccessSourceTypeLabelByType(normalizeDataAccessSourceType(access));
};

const isDataAccessEnabled = (access = {}) => {
    return String(access?.status ?? 1) === '1' || Number(access?.status ?? 1) === 1;
};

const getDataAccessSubTitle = (access = {}) => {
    const sourceType = normalizeDataAccessSourceType(access);
    if (sourceType === 'http') {
        const method = access?.httpConfig?.method || 'GET';
        const url = access?.httpConfig?.url || '-';
        return `HTTP ${method} ${url}`;
    }
    if (sourceType === 'file') {
        const fileSource = access?.fileSourceName || access?.fileSourceId || access?.physicalTableName || '-';
        return `文件源 ${fileSource}`;
    }
    const db = access?.dbName || access?.dbCode || '-';
    const table = access?.tableName || access?.physicalTableName || '';
    return table ? `数据库 ${db} · ${table}` : `数据库 ${db}`;
};

const normalizeDataAccessSearchText = (value) => String(value || '').trim().toLowerCase();

const collectDataAccessSearchFields = (access = {}) => {
    const fields = [
        access?.accessName,
        access?.accessCode,
        access?.dbCode,
        access?.dbName,
        access?.tableName,
        access?.physicalTableName,
        access?.fileSourceId,
        access?.fileSourceName,
        access?.mode,
        access?.resultType,
        access?.httpConfig?.method,
        access?.httpConfig?.url
    ];
    (access?.outputFields || []).forEach((field) => {
        fields.push(field?.name, field?.alias, field?.description);
    });
    const sourceFields = access?.blueprintData?.outputStructure?.sourceFields;
    if (Array.isArray(sourceFields)) {
        sourceFields.forEach((field) => {
            fields.push(field?.sourceKey, field?.resultKey, field?.name, field?.alias);
        });
    }
    return fields.map(normalizeDataAccessSearchText).filter(Boolean);
};

const matchesDataAccessSearch = (access = {}, keyword = '') => {
    const normalizedKeyword = normalizeDataAccessSearchText(keyword);
    if (!normalizedKeyword) return true;
    return collectDataAccessSearchFields(access).some((field) => field.includes(normalizedKeyword));
};

const createDataAccessParamRows = (access) => {
    if (!access || !Array.isArray(access.inputParams)) return [];
    return access.inputParams.map((param) => ({
        key: String(param?.name || '').trim(),
        value: param?.defaultValue ?? '',
        valueSource: 'input',
        variableName: ''
    }));
};

/** @template T @param {T[]} nodes @returns {T[]} */
const sortDataAccessNodes = (nodes = []) => {
    return [...nodes].sort((left, right) => {
        if (left.selected !== right.selected) return left.selected ? -1 : 1;
        if (left.score !== right.score) return right.score - left.score;
        return String(left.access?.accessName || left.access?.accessCode || '')
            .localeCompare(String(right.access?.accessName || right.access?.accessCode || ''), 'zh-Hans-CN');
    });
};
const selectionPatch = (source, catalog, accessCode, { initializeParams = true, forceParams = false } = {}) => {
    const normalized = String(accessCode || '').trim();
    const identity = source.accessId && normalized !== source.accessCode ? { accessId: '' } : {};
    if (!normalized) return { ...identity, accessCode: '', accessName: '' };
    const access = catalog.find(item => String(item?.accessCode || '').trim() === normalized);
    if (!access) return { ...identity, accessCode: normalized };
    const patch = { ...identity, accessCode: access.accessCode || normalized, accessName: access.accessName || source.accessName || '' };
    const meaningful = (source.params || []).some(item => String(item?.key ?? '').trim() || String(item?.value ?? '').trim() || String(item?.variableName ?? '').trim());
    if (initializeParams && (forceParams || !meaningful)) return { ...patch, params: createDataAccessParamRows(access) };
    return patch;
};
return { getCurrentComponentDataAccessGuide, getDataAccessCompatibilityInfo, normalizeDataAccessSourceType, getDataAccessSourceTypeLabelByType, getDataAccessSourceTypeLabel, isDataAccessEnabled, getDataAccessSubTitle, matchesDataAccessSearch, createDataAccessParamRows, sortDataAccessNodes, selectionPatch };
}
