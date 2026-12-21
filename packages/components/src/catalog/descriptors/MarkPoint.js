export function createMetadata() {
    return {
        displayName: '标注点',
        description: '在三维空间中显示点位标记',
        icon: '📍',
        category: 'markers',
        defaultConfig: {
            position: [0, 1, 0],
            color: '#ff0000',
            size: 0.5,
            label: '标注点'
        },
        methods: [
            {
                name: 'updateConfig',
                title: '更新点配置',
                description: '更新标注点参数',
                params: [
                    { name: 'newConfig', title: '配置对象', type: 'object', required: true }
                ]
            }
        ],
        configSchema: [
            {
                key: 'position',
                label: '位置',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'color',
                label: '颜色',
                type: 'color',
                default: '#ff0000'
            },
            {
                key: 'size',
                label: '大小',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'label',
                label: '标签',
                type: 'text',
                default: ''
            }
        ]
    };
}
