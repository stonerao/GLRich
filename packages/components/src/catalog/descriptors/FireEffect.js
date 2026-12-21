export const createDefaultConfig = () => ({ size: 10, color: '#ff6600' });

export function createMetadata() {
    return {
        displayName: '基础火焰占位效果',
        description: '以半透明八边圆锥和周期性纵向缩放表现火焰；不是粒子、体积或物理火焰。size 是圆锥半径，高度为其两倍；更新配置会释放并重建几何和材质。',
        icon: '🔥', category: 'effects', defaultConfig: createDefaultConfig(),
        configSchema: [
            { key: 'size', type: 'number', label: '圆锥半径' },
            { key: 'color', type: 'color', label: '颜色' }
        ],
        methods: [{ name: 'updateConfig', params: [{ name: 'newConfig', type: 'object', required: true }] }],
        eventDefinitions: []
    };
}
