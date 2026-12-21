export const PROTOCOL_OPTIONS = ['opcua', 'modbus-tcp', 'bacnet-ip', 'siemens-s7', 'edge-gateway'];
export const POINT_DATA_TYPES = ['number', 'boolean', 'string', 'json'];

export const hashString = (value = '') => {
    return String(value).split('').reduce((total, char) => total + char.charCodeAt(0), 0);
};

export const createProtocolPoint = (index = 0) => ({
    id: `point_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 8)}`,
    name: `point_${index + 1}`,
    address: '',
    dataType: 'number',
    variableName: '',
    samplingMs: 1000,
    transform: 'return value;'
});

export const createProtocolConnection = (protocol = 'opcua') => ({
    id: `conn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    protocol: PROTOCOL_OPTIONS.includes(protocol) ? protocol : 'opcua',
    endpoint: '',
    description: '',
    enabled: true,
    pollingMs: 1000,
    timeoutMs: 5000,
    retryMs: 3000,
    unitId: 1,
    rack: 0,
    slot: 1,
    securityMode: 'none',
    gatewayPath: '',
    topicPrefix: '',
    tags: [createProtocolPoint()],
    status: 'idle',
    lastError: '',
    lastTestAt: null,
    lastConnectedAt: null,
    lastCollectedAt: null,
    lastLatencyMs: null,
    lastCollectionCount: 0,
    successCount: 0,
    failureCount: 0
});

export const normalizeProtocolPoint = (point = {}, index = 0) => ({
    ...createProtocolPoint(index),
    ...point,
    id: point.id || createProtocolPoint(index).id,
    dataType: POINT_DATA_TYPES.includes(point.dataType) ? point.dataType : 'number',
    samplingMs: Number.isFinite(Number(point.samplingMs)) ? Math.max(0, Number(point.samplingMs)) : 1000,
    transform: typeof point.transform === 'string' ? point.transform : 'return value;'
});

export const normalizeProtocolConnection = (connection = {}, index = 0) => {
    const base = createProtocolConnection(connection.protocol);
    return {
        ...base,
        ...connection,
        id: connection.id || `conn_${Date.now()}_${index}`,
        protocol: PROTOCOL_OPTIONS.includes(connection.protocol) ? connection.protocol : base.protocol,
        pollingMs: Number.isFinite(Number(connection.pollingMs)) ? Math.max(0, Number(connection.pollingMs)) : base.pollingMs,
        timeoutMs: Number.isFinite(Number(connection.timeoutMs)) ? Math.max(0, Number(connection.timeoutMs)) : base.timeoutMs,
        retryMs: Number.isFinite(Number(connection.retryMs)) ? Math.max(0, Number(connection.retryMs)) : base.retryMs,
        unitId: Number.isFinite(Number(connection.unitId)) ? Number(connection.unitId) : base.unitId,
        rack: Number.isFinite(Number(connection.rack)) ? Number(connection.rack) : base.rack,
        slot: Number.isFinite(Number(connection.slot)) ? Number(connection.slot) : base.slot,
        tags: Array.isArray(connection.tags) && connection.tags.length > 0
            ? connection.tags.map((item, itemIndex) => normalizeProtocolPoint(item, itemIndex))
            : [createProtocolPoint()]
    };
};

export const executeTransform = (sourceValue, transformCode) => {
    if (!transformCode || typeof transformCode !== 'string') {
        return sourceValue;
    }

    try {
        const handler = new Function('value', 'return (() => {\n' + transformCode + '\n})()');
        return handler(sourceValue);
    } catch {
        return sourceValue;
    }
};

export const generateSampleValue = (connection, tag, timestamp = Date.now()) => {
    const seed = hashString(`${connection.id}:${tag.address}:${tag.name}`);
    if (tag.dataType === 'boolean') {
        return ((Math.floor(timestamp / 1000) + seed) % 2) === 0;
    }

    if (tag.dataType === 'string') {
        return `${connection.protocol}:${tag.name}:${new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })}`;
    }

    if (tag.dataType === 'json') {
        return {
            value: Number((((timestamp / 1000) + seed) % 100).toFixed(2)),
            quality: 'good',
            source: connection.protocol,
            address: tag.address || ''
        };
    }

    const base = (Math.sin((timestamp / 2500) + seed) + 1) * 50;
    return Number(base.toFixed(2));
};

