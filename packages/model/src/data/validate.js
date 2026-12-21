const ARRAY_CANDIDATE_KEYS = [
    'points',
    'labels',
    'devices',
    'areas',
    'lines',
    'data',
    'rawData',
    'payload',
    'list',
    'rows',
    'items',
    'records',
    'result',
    'source'
];

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isFiniteNumber = (value) => {
    const n = Number(value);
    return Number.isFinite(n);
};

const getValueByPath = (value, path = '') => {
    const parts = String(path || '')
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .map((item) => item.trim())
        .filter(Boolean);
    if (!parts.length) return value;

    let current = value;
    for (const part of parts) {
        if (current === null || current === undefined) return undefined;
        current = current[part];
    }
    return current;
};

const getTypeLabel = (value) => {
    if (Array.isArray(value)) return 'array';
    if (value === null) return 'null';
    return typeof value;
};

const extractRows = (value) => {
    if (Array.isArray(value)) return value;
    if (!isPlainObject(value)) return [];

    for (const key of ARRAY_CANDIDATE_KEYS) {
        if (Array.isArray(value[key])) return value[key];
    }

    for (const key of ['data', 'result', 'source']) {
        const rows = extractRows(value[key]);
        if (rows.length) return rows;
    }

    return [];
};

const hasAnyField = (row, fields = []) => fields.some((field) => {
    const value = getValueByPath(row, field);
    return value !== null && value !== undefined && value !== '';
});

const hasNumberField = (row, fields = []) => fields.some((field) => isFiniteNumber(getValueByPath(row, field)));

const hasPosition = (row) => {
    const position = row?.position ?? row?.xyz ?? row?.coordinate ?? row?.coordinates ?? row?.coords;
    if (Array.isArray(position)) {
        return isFiniteNumber(position[0]) && isFiniteNumber(position[2] ?? position[1]);
    }
    if (isPlainObject(position)) {
        return isFiniteNumber(position.x) && isFiniteNumber(position.z);
    }
    return hasNumberField(row, ['x', 'lng', 'lon', 'longitude'])
        && hasNumberField(row, ['z', 'lat', 'latitude']);
};

const hasFullPosition = (row) => {
    const position = row?.position ?? row?.xyz ?? row?.coordinate ?? row?.coordinates ?? row?.coords;
    if (Array.isArray(position)) {
        return isFiniteNumber(position[0]) && isFiniteNumber(position[1]) && isFiniteNumber(position[2]);
    }
    if (isPlainObject(position)) {
        return isFiniteNumber(position.x) && isFiniteNumber(position.y) && isFiniteNumber(position.z);
    }
    return hasNumberField(row, ['x', 'lng', 'lon', 'longitude'])
        && hasNumberField(row, ['y', 'height', 'alt', 'altitude'])
        && hasNumberField(row, ['z', 'lat', 'latitude']);
};

const makeBaseResult = (componentType = '', source = {}, data) => ({
    status: 'success',
    success: true,
    title: '接口可用',
    summary: '接口返回数据可被当前绑定目标识别。',
    metrics: [
        { label: '组件', value: componentType || '-' },
        { label: '最终类型', value: getTypeLabel(data) },
        { label: '绑定目标', value: getBindingLabels(source).join('、') || '-' }
    ],
    passes: [],
    warnings: [],
    errors: []
});

const finalize = (result) => {
    if (result.errors.length > 0) {
        result.status = 'error';
        result.success = false;
        result.title = '结构不匹配';
        result.summary = result.errors[0] || '转换后的数据结构不符合当前组件要求。';
        return result;
    }
    if (result.warnings.length > 0) {
        result.status = 'warning';
        result.success = true;
        result.title = '结构可用，有提示';
        result.summary = result.warnings[0] || '接口可用，但建议补充字段映射。';
        return result;
    }
    return result;
};

const getBindingLabels = (source = {}) => {
    const labels = [];
    const properties = Array.isArray(source.bindProperties)
        ? source.bindProperties
        : (source.bindProperty ? [source.bindProperty] : []);
    properties.filter(Boolean).forEach((item) => labels.push(`属性:${item}`));

    if (Array.isArray(source.methodBindings)) {
        source.methodBindings
            .filter((item) => item?.enabled !== false && item?.methodName)
            .forEach((item) => labels.push(`方法:${item.methodName}`));
    } else if (source.methodBinding?.enabled && source.methodBinding?.methodName) {
        labels.push(`方法:${source.methodBinding.methodName}`);
    }
    return labels;
};

const getRowsOrError = (result, data, label = '数据') => {
    const rows = extractRows(data);
    result.metrics.push({ label: '解析条数', value: rows.length });
    if (!rows.length) {
        result.errors.push(`${label}需要数组结构，当前未解析到可用列表。`);
    }
    return rows;
};

const validateRows = (result, rows, options = {}) => {
    const {
        label = '列表数据',
        requirePosition = false,
        requireFullPosition = false,
        requireIdOrName = false,
        requireValue = false,
        valueFields = ['value'],
        extraRequired = []
    } = options;

    if (!rows.length) return;
    const sampleRows = rows.slice(0, Math.min(rows.length, 20)).filter((row) => isPlainObject(row));
    if (!sampleRows.length) {
        result.errors.push(`${label}的行数据需要是对象结构。`);
        return;
    }

    if (requireIdOrName) {
        const matched = sampleRows.filter((row) => hasAnyField(row, ['id', 'name', 'pointId', 'deviceId', 'code', 'title']));
        if (matched.length === 0) {
            result.warnings.push(`${label}缺少稳定 id/name 字段，后续轮询可能无法按同一对象增量更新。`);
        } else {
            result.passes.push(`${label}已识别 id/name 字段。`);
        }
    }

    if (requirePosition || requireFullPosition) {
        const matched = sampleRows.filter((row) => (requireFullPosition ? hasFullPosition(row) : hasPosition(row)));
        if (matched.length === 0) {
            result.errors.push(`${label}缺少坐标字段，需要 position/xyz 或 x/z 坐标字段。`);
        } else {
            result.passes.push(`${label}已识别 ${matched.length}/${sampleRows.length} 条坐标。`);
        }
        if (!requireFullPosition && matched.length > 0) {
            const fullMatched = sampleRows.filter((row) => hasFullPosition(row));
            if (fullMatched.length < sampleRows.length) {
                result.warnings.push(`${label}部分数据缺少 y/height/alt 字段，将使用组件默认高度。`);
            }
        }
    }

    if (requireValue) {
        const matched = sampleRows.filter((row) => valueFields.some((field) => isFiniteNumber(getValueByPath(row, field))));
        if (matched.length === 0) {
            result.errors.push(`${label}缺少数值字段，需要 ${valueFields.join('/')}。`);
        } else {
            result.passes.push(`${label}已识别数值字段。`);
        }
    }

    extraRequired.forEach((fieldGroup) => {
        const fields = Array.isArray(fieldGroup) ? fieldGroup : [fieldGroup];
        const matched = sampleRows.filter((row) => hasAnyField(row, fields));
        if (matched.length === 0) {
            result.errors.push(`${label}缺少字段：${fields.join('/')}。`);
        }
    });
};

const validateGeoJson = (result, data) => {
    const featureCollection = data?.type === 'FeatureCollection' ? data : null;
    const features = Array.isArray(data?.features) ? data.features : [];
    if (!featureCollection && !features.length) {
        result.errors.push('GeoJSON 需要 FeatureCollection 或 features 数组。');
        return;
    }
    if (!features.length) {
        result.errors.push('GeoJSON features 为空。');
        return;
    }
    result.metrics.push({ label: 'Feature 数', value: features.length });
    result.passes.push('已识别 GeoJSON FeatureCollection。');
};

const validateComponentData = (result, componentType, source, data) => {
    if (data?.__transformError) {
        result.errors.push(`数据转换失败：${data.__transformError}`);
        return;
    }
    if (data === null || data === undefined || data === '') {
        result.errors.push('转换结果为空，无法绑定到组件。');
        return;
    }

    const normalizedType = String(componentType || '');
    if (normalizedType === 'GeoJSONLoader') {
        validateGeoJson(result, data);
        return;
    }

    if (normalizedType === 'CameraPointManager') {
        const rows = getRowsOrError(result, data, '摄像头点位');
        validateRows(result, rows, {
            label: '摄像头点位',
            requirePosition: true,
            requireIdOrName: true
        });
        return;
    }

    if (normalizedType === 'Heatmap') {
        const rows = getRowsOrError(result, data, '热力图');
        validateRows(result, rows, {
            label: '热力图',
            requirePosition: true,
            requireValue: true,
            valueFields: ['value', 'heat', 'count', 'score', 'num']
        });
        return;
    }

    if (normalizedType === 'Label3D') {
        const rows = getRowsOrError(result, data, '三维标签');
        validateRows(result, rows, {
            label: '三维标签',
            requirePosition: true,
            requireIdOrName: true,
            extraRequired: [['label', 'text', 'name', 'title']]
        });
        return;
    }

    if (normalizedType === 'PointTypeMarkerManager') {
        const rows = getRowsOrError(result, data, '多类型点位');
        validateRows(result, rows, {
            label: '多类型点位',
            requirePosition: true,
            requireIdOrName: true
        });
        return;
    }

    if (normalizedType === 'TrafficRoadsideDeviceManager') {
        const rows = getRowsOrError(result, data, '路侧设备位置');
        validateRows(result, rows, {
            label: '路侧设备位置',
            requirePosition: true,
            requireIdOrName: true
        });
        return;
    }

    if (normalizedType === 'AreaBlock') {
        const rows = getRowsOrError(result, data, '区域块');
        validateRows(result, rows, {
            label: '区域块',
            requireIdOrName: true,
            extraRequired: [['points', 'vertices', 'coords', 'coordinates']]
        });
        return;
    }

    if (normalizedType === 'MigrationLine') {
        const rows = getRowsOrError(result, data, '迁移线');
        validateRows(result, rows, {
            label: '迁移线',
            requireIdOrName: true,
            extraRequired: [['points', 'path', 'coords', 'coordinates', 'start', 'from', 'source']]
        });
        return;
    }

    if (Array.isArray(data)) {
        result.metrics.push({ label: '解析条数', value: data.length });
        if (!data.length) result.warnings.push('转换结果为空数组，请确认接口当前是否有数据。');
        else result.passes.push('转换结果为数组，可继续绑定。');
        return;
    }

    if (isPlainObject(data)) {
        result.metrics.push({ label: '字段数', value: Object.keys(data).length });
        result.passes.push('转换结果为对象，可继续绑定。');
        return;
    }

    result.passes.push('转换结果为基础值，可继续绑定。');
};

/** @param {{ componentType?: string, source?: Record<string, unknown>, data?: unknown }} [options] */
export const validateBindingPreview = ({ componentType = '', source = {}, data } = {}) => {
    const result = makeBaseResult(componentType, source, data);
    validateComponentData(result, componentType, source, data);
    if (!result.passes.length && !result.errors.length) {
        result.passes.push('接口返回数据已完成基础校验。');
    }
    return finalize(result);
};
