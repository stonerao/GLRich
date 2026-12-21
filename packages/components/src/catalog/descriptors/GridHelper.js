export const createDefaultConfig = () => ({
    size: 100,
    divisions: 10,
    colorCenterLine: '#444444',
    colorGrid: '#888888'
});

export function createMetadata() {
    const defaults = createDefaultConfig();
    return {
        displayName: '网格辅助',
        description: '显示网格辅助线，colorCenterLine 配置中心线颜色，colorGrid 配置普通网格线颜色。updateConfig 合并配置后释放旧几何体和材质并重建网格；不使用 color 字段。',
        icon: '📐',
        category: 'helpers',
        defaultConfig: defaults,
        methods: [
            {
                name: 'updateConfig',
                title: '更新网格参数',
                description: '更新网格尺寸、分割和颜色',
                params: [
                    { name: 'newConfig', title: '配置对象', type: 'object', required: true }
                ]
            }
        ],
        configSchema: [
            {
                key: 'size',
                label: '网格大小',
                type: 'number',
                default: defaults.size,
                min: 1,
                max: 100
            },
            {
                key: 'divisions',
                label: '分割数',
                type: 'number',
                default: defaults.divisions,
                min: 1,
                max: 100
            },
            {
                key: 'colorCenterLine',
                label: '中心线颜色',
                type: 'color',
                default: defaults.colorCenterLine
            },
            {
                key: 'colorGrid',
                label: '网格线颜色',
                type: 'color',
                default: defaults.colorGrid
            }
        ]
    };
}
