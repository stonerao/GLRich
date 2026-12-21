export function createMetadata() {
    return {
        displayName: '标注区域',
        description: '在三维空间中显示平面标注区域',
        icon: '⬜',
        category: 'markers',
        defaultConfig: {
            width: 10,
            height: 10,
            color: '#0000ff',
            opacity: 0.3
        },
        methods: [
            {
                name: 'updateConfig',
                title: '更新区域配置',
                description: '更新标注区域参数',
                params: [
                    { name: 'newConfig', title: '配置对象', type: 'object', required: true }
                ]
            }
        ],
        configSchema: [
            {
                key: 'width',
                label: '宽度',
                type: 'number',
                default: 10,
                min: 0.1,
                max: 1000,
                step: 1
            },
            {
                key: 'height',
                label: '高度',
                type: 'number',
                default: 10,
                min: 0.1,
                max: 1000,
                step: 1
            },
            {
                key: 'color',
                label: '颜色',
                type: 'color',
                default: '#0000ff'
            },
            {
                key: 'opacity',
                label: '透明度',
                type: 'number',
                default: 0.3,
                min: 0,
                max: 1,
                step: 0.1
            }
        ]
    };
}
