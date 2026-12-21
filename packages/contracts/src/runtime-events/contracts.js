const FIELD_TYPE = {
    STRING: 'string',
    NUMBER: 'number',
    BOOLEAN: 'boolean',
    OBJECT: 'object',
    ARRAY: 'array',
    ANY: 'any'
};

const commonFields = [
    { key: 'data', label: '业务数据', type: FIELD_TYPE.OBJECT, sample: { id: 'target_001', name: '三维对象' } },
    { key: 'data.id', label: '业务ID', type: FIELD_TYPE.STRING, sample: 'target_001' },
    { key: 'data.name', label: '名称', type: FIELD_TYPE.STRING, sample: '三维对象' },
    { key: 'data.type', label: '业务类型', type: FIELD_TYPE.STRING, sample: 'object' },
    { key: 'meta', label: '三维信息', type: FIELD_TYPE.OBJECT, sample: { timestamp: 1710000000000 } },
    { key: 'meta.point', label: '点击坐标', type: FIELD_TYPE.OBJECT, sample: { x: 12.34, y: 0, z: 56.78 } },
    { key: 'meta.point.x', label: 'X 坐标', type: FIELD_TYPE.NUMBER, sample: 12.34 },
    { key: 'meta.point.y', label: 'Y 坐标', type: FIELD_TYPE.NUMBER, sample: 0 },
    { key: 'meta.point.z', label: 'Z 坐标', type: FIELD_TYPE.NUMBER, sample: 56.78 },
    { key: 'meta.longitude', label: '经度', type: FIELD_TYPE.NUMBER, sample: 121.4 },
    { key: 'meta.latitude', label: '纬度', type: FIELD_TYPE.NUMBER, sample: 31.2 },
    { key: 'meta.timestamp', label: '触发时间', type: FIELD_TYPE.NUMBER, sample: 1710000000000 },
    { key: 'target', label: '当前对象', type: FIELD_TYPE.OBJECT, sample: { id: 'target_001', name: '三维对象' } },
    { key: 'target.id', label: '对象ID', type: FIELD_TYPE.STRING, sample: 'target_001' },
    { key: 'target.type', label: '对象类型', type: FIELD_TYPE.STRING, sample: 'object' },
    { key: 'target.name', label: '对象名称', type: FIELD_TYPE.STRING, sample: '三维对象' },
    { key: 'target.path', label: '对象路径', type: FIELD_TYPE.STRING, sample: '' },
    { key: 'target.uuid', label: '对象 UUID', type: FIELD_TYPE.STRING, sample: 'uuid' },
    { key: 'component', label: '三维组件', type: FIELD_TYPE.OBJECT, sample: { id: 'component_001', type: 'Component', name: '三维组件' } },
    { key: 'component.id', label: '三维组件ID', type: FIELD_TYPE.STRING, sample: 'component_001' },
    { key: 'component.type', label: '三维组件类型', type: FIELD_TYPE.STRING, sample: 'ModelLoader' },
    { key: 'component.name', label: '三维组件名称', type: FIELD_TYPE.STRING, sample: '模型加载器' }
];

const modelFields = [
    { key: 'data.nodePath', label: '模型节点路径', type: FIELD_TYPE.STRING, sample: 'root/设备/阀门' },
    { key: 'data.meshName', label: 'Mesh 名称', type: FIELD_TYPE.STRING, sample: 'Valve_001' },
    { key: 'data.objectUuid', label: '对象 UUID', type: FIELD_TYPE.STRING, sample: 'uuid' },
    { key: 'meta.nodePath', label: '模型节点路径', type: FIELD_TYPE.STRING, sample: 'root/设备/阀门' },
    { key: 'meta.meshName', label: 'Mesh 名称', type: FIELD_TYPE.STRING, sample: 'Valve_001' },
    { key: 'meta.objectUuid', label: '对象 UUID', type: FIELD_TYPE.STRING, sample: 'uuid' },
    { key: 'target.path', label: '模型节点路径', type: FIELD_TYPE.STRING, sample: 'root/设备/阀门' },
    { key: 'target.meshName', label: 'Mesh 名称', type: FIELD_TYPE.STRING, sample: 'Valve_001' }
];

const geojsonFields = [
    { key: 'data.adcode', label: '行政区编码', type: FIELD_TYPE.STRING, sample: '310000' },
    { key: 'data.regionId', label: '区域ID', type: FIELD_TYPE.STRING, sample: '310000' },
    { key: 'data.regionName', label: '区域名称', type: FIELD_TYPE.STRING, sample: '上海市' },
    { key: 'data.value', label: '指标值', type: FIELD_TYPE.NUMBER, sample: 128 },
    { key: 'target.type', label: '对象类型', type: FIELD_TYPE.STRING, sample: 'geojson-feature' }
];

const pointFields = [
    { key: 'data.pointId', label: '点位ID', type: FIELD_TYPE.STRING, sample: 'point_001' },
    { key: 'data.position', label: '点位坐标', type: FIELD_TYPE.OBJECT, sample: { x: 1, y: 2, z: 3 } },
    { key: 'data.position.x', label: '点位 X', type: FIELD_TYPE.NUMBER, sample: 1 },
    { key: 'data.position.y', label: '点位 Y', type: FIELD_TYPE.NUMBER, sample: 2 },
    { key: 'data.position.z', label: '点位 Z', type: FIELD_TYPE.NUMBER, sample: 3 },
    { key: 'target.type', label: '对象类型', type: FIELD_TYPE.STRING, sample: 'point' }
];

const vehicleDeviceFields = [
    { key: 'data.plateNo', label: '车牌号', type: FIELD_TYPE.STRING, sample: '沪A12345' },
    { key: 'data.driverName', label: '驾驶员', type: FIELD_TYPE.STRING, sample: '张三' },
    { key: 'data.driverPhone', label: '驾驶员电话', type: FIELD_TYPE.STRING, sample: '13800000000' },
    { key: 'data.longitude', label: '经度', type: FIELD_TYPE.NUMBER, sample: 121.4 },
    { key: 'data.latitude', label: '纬度', type: FIELD_TYPE.NUMBER, sample: 31.2 },
    { key: 'data.status', label: '状态', type: FIELD_TYPE.STRING, sample: 'online' },
    { key: 'data.speed', label: '速度', type: FIELD_TYPE.NUMBER, sample: 42 },
    { key: 'target.type', label: '对象类型', type: FIELD_TYPE.STRING, sample: 'business-object' }
];

const contracts = [
    {
        id: 'model',
        label: '模型节点',
        componentTypes: ['ModelLoader', 'GaussianSplatLoader'],
        fields: [...commonFields, ...modelFields]
    },
    {
        id: 'geojson',
        label: 'GeoJSON / 数据城市',
        componentTypes: ['GeoJSONLoader'],
        fields: [...commonFields, ...geojsonFields]
    },
    {
        id: 'point',
        label: '点位 / 标记',
        componentTypes: ['CameraPointManager', 'PointTypeMarkerManager', 'MarkPoint', 'Label3D', 'MarkArea', 'MarkLine'],
        fields: [...commonFields, ...pointFields]
    },
    {
        id: 'vehicle-device',
        label: '车辆 / 设备',
        componentTypes: ['TrafficRoadsideDeviceManager', 'DeviceExplodedView', 'MigrationLine', 'PathAnimation', 'MultiPathAnimation'],
        fields: [...commonFields, ...vehicleDeviceFields]
    },
    {
        id: 'fallback',
        label: '通用三维组件',
        componentTypes: ['*'],
        fields: commonFields
    }
];

const normalizeType = (value) => String(value || '').trim();

export const getW3DEventContractDefinitions = () => contracts.map((contract) => ({
    id: contract.id,
    label: contract.label,
    componentTypes: [...contract.componentTypes],
    fields: contract.fields.map((field) => ({ ...field }))
}));

export const getW3DEventContractForType = (componentType = '') => {
    const type = normalizeType(componentType);
    return contracts.find((contract) => contract.componentTypes.includes(type))
        || contracts.find((contract) => contract.id === 'fallback');
};

export const getW3DContractFieldsForType = (componentType = '') => {
    const contract = getW3DEventContractForType(componentType);
    return contract?.fields || commonFields;
};

export const getKnownW3DContractComponentTypes = () => Array.from(new Set(
    contracts.flatMap((contract) => contract.componentTypes).filter((type) => type !== '*')
));
