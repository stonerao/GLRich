export const stationFacilitiesDefaults = {
    preset: 'none', ticketGates: true, departureBoards: true, serviceDesks: true, rotateTimetable: true,
};

export const createDefaultConfig = () => ({
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    stationFacilities: { ...stationFacilitiesDefaults },
    modelUrl: '',
    instanceCount: 1000,
    positions: [],
    rotations: [],
    scales: [],
    instancesData: null, // 实例数据数组，格式：[{ position, rotation, scale }, ...]
    normalColor: 0x00ff00,
    hoverColor: 0xffff00,
    clickedColor: 0xff0000,
    layout: 'grid',
    gridSize: { x: 100, z: 100 },
    spacing: { x: 10, z: 10 },
    enableInteraction: true
});

export function createMetadata() {
    return {
        displayName: '实例化模型',
        description: '将模型网格转换为 InstancedMesh，支持模型文件布局与车站站内设施预设。模型文件须使用可访问的 URL，实例变换方法仅更新运行时矩阵。',
        icon: '🧩', category: 'geometry', defaultConfig: createDefaultConfig(),
        configSchema: [
            { key: 'stationFacilities.preset', label: '模型来源', type: 'select', default: 'none', options: [
                { value: 'none', label: '模型文件' }, { value: 'yiwuStation', label: '车站 · 站内设施' },
            ] },
            { key: 'modelUrl', label: '模型文件', type: 'asset', category: 'model', default: '' },
            { key: 'stationFacilities.ticketGates', label: '检票口', type: 'boolean', default: true },
            { key: 'stationFacilities.departureBoards', label: '车次大屏', type: 'boolean', default: true },
            { key: 'stationFacilities.serviceDesks', label: '问询台', type: 'boolean', default: true },
            { key: 'stationFacilities.rotateTimetable', label: '轮播示例车次', type: 'boolean', default: true },
        ],
        methods: [
            { name: 'setInstancesData', description: '设置实例配置并切换 custom 布局；已有实例数量变化时需重建', params: [{ name: 'instancesData', type: 'array', required: true }] },
            { name: 'updateAllInstances', description: '从配置应用变换并恢复正常颜色', params: [] },
            { name: 'updateInstanceTransform', params: [
                { name: 'index', type: 'number', required: true },
                { name: 'position', type: 'object', required: true },
                { name: 'rotation', type: 'object', required: true },
                { name: 'scale', type: 'object', required: true }
            ] },
            { name: 'updateInstanceColor', params: [{ name: 'index', type: 'number', required: true }, { name: 'color', type: 'number', required: true }] },
            { name: 'resetInstanceColor', params: [{ name: 'index', type: 'number', required: true }] },
            { name: 'resetAllColors', params: [] }
        ],
        eventDefinitions: [
            { name: 'loadStart' }, { name: 'loadProgress' }, { name: 'loadError' },
            { name: 'loadComplete', description: '挂载流程结束发出，须结合 isLoaded 判断模型是否成功加载' },
            { name: 'instanceMouseEnter' }, { name: 'instanceMouseLeave' }, { name: 'instanceClick' }, { name: 'resetColors' }
        ]
    };
}

