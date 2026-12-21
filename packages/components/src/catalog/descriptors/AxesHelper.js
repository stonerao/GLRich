export const createDefaultConfig = () => ({ size: 50 });

export function createMetadata() {
    return {
        displayName: '坐标轴辅助',
        description: '显示三轴方向辅助线，size 在挂载时用于创建几何体。',
        icon: '📐',
        category: 'helpers',
        defaultConfig: createDefaultConfig(),
        configSchema: [{ key: 'size', type: 'number', label: '坐标轴尺寸' }],
        methods: [],
        eventDefinitions: []
    };
}
