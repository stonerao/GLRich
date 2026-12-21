export const createDefaultConfig = () => ({
    geometryType: 'plane', modelRef: '', width: 100, height: 100, position: [0, 0, 0],
    preset: 'pool', waveModel: 'flow', animationSpeed: 1, materialNames: null, surfaceRules: [], layer: 3,
    reflection: true, reflectionResolution: 512, reflectionInterval: 1 / 15,
    reflectionDistance: 250, reflectionUpdatesPerFrame: 2, reflectionStaticScene: false,
    reflectionBackgroundLayer: 4, reflectionBackgroundInterval: 0.33, reflectionLayers: null
});

export function createMetadata() {
    return {
        displayName: '水面效果',
        description: '绑定模型原始水面或创建平面；池塘、流渠、清水预设，平面反射、共享主场景颜色/深度折射和有预算的更新。',
        icon: '💧',
        category: 'effects',
        defaultConfig: createDefaultConfig(),
        configSchema: [
            { key: 'geometryType', type: 'select', label: '水面来源', options: [{ label: '平面', value: 'plane' }, { label: '模型水面', value: 'model' }] },
            { key: 'modelRef', type: 'string', label: '模型组件名称' },
            { key: 'preset', type: 'select', label: '水面预设', options: [{ label: '池塘', value: 'pool' }, { label: '流渠', value: 'flow' }, { label: '清水', value: 'clear' }] },
            { key: 'width', type: 'number', label: '宽度' },
            { key: 'height', type: 'number', label: '高度' },
            { key: 'color', type: 'color', label: '颜色' },
            { key: 'animationSpeed', type: 'number', label: '动画速度', min: 0 },
            { key: 'layer', type: 'number', label: '水面层', min: 0, max: 31 },
            { key: 'reflection', type: 'boolean', label: '启用反射' },
            { key: 'reflectionResolution', type: 'number', label: '反射纹理尺寸', min: 128, max: 2048 },
            { key: 'reflectionInterval', type: 'number', label: '反射更新间隔（秒）', min: 0 },
            { key: 'reflectionUpdatesPerFrame', type: 'number', label: '每帧反射预算', min: 1, max: 8 },
            { key: 'reflectionStaticScene', type: 'boolean', label: '缓存静态反射' }
        ],
        methods: [
            { name: 'refreshBindings', title: '刷新水面绑定' },
            { name: 'setAnimationTime', title: '设置水面时刻', description: '外部时钟秒数；null 恢复内部时钟' },
            { name: 'setAnimationPaused', title: '冻结水面时钟' },
            { name: 'getAnimationState', title: '获取完整水面时钟' },
            { name: 'restoreAnimationState', title: '恢复完整水面时钟' }
        ],
        eventDefinitions: [{ name: 'bound', title: '水面绑定完成', description: '返回从原模型提取的水面清单' }]
    };
}
