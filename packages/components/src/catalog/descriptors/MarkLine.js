export function createMetadata() {
    return {
        displayName: '标注线',
        description: '在三维空间中显示连接多点的线条',
        icon: '📏',
        category: 'markers',
        defaultConfig: {
            points: [
                { x: -5, y: 0, z: 0 },
                { x: 0, y: 3, z: 0 },
                { x: 5, y: 0, z: 0 }
            ],
            color: '#00ff00',
            lineWidth: 2
        },
        methods: [
            {
                name: 'updateConfig',
                title: '更新线配置',
                description: '更新标注线参数',
                params: [
                    { name: 'newConfig', title: '配置对象', type: 'object', required: true }
                ]
            }
        ],
        configSchema: [
            {
                key: 'color',
                label: '颜色',
                type: 'color',
                default: '#00ff00'
            },
            {
                key: 'lineWidth',
                label: '线宽',
                type: 'number',
                default: 2,
                min: 1,
                max: 10,
                step: 1
            }
        ]
    };
}
