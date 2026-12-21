export function createMetadata() {
    return {
        displayName: '包围盒辅助',
        description: '显示目标对象的包围盒（用于选中高亮）',
        icon: '🟨',
        category: 'helpers',
        defaultConfig: {
            target: null,
            color: '#ffff00',
            autoUpdate: true
        },
        methods: [
            {
                name: 'updateConfig',
                title: '更新包围盒配置',
                description: '更新目标对象、颜色和自动更新参数',
                params: [
                    { name: 'newConfig', title: '配置对象', type: 'object', required: true }
                ]
            }
        ]
    };
}
