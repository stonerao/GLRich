export function createMetadata() {
    return {
        displayName: '变换控制器',
        description: '对选中的 3D 物体进行平移/旋转/缩放操作',
        icon: '🧭',
        category: 'controls',
        defaultConfig: {
            mode: 'translate',
            size: 1,
            space: 'world',
            enabled: true,
            disableOrbitOnDrag: true
        },
        methods: [
            {
                name: 'attach',
                title: '附加对象',
                description: '将控制器附加到目标对象',
                params: [
                    { name: 'object', title: '目标对象', type: 'object', required: true }
                ]
            },
            { name: 'detach', title: '取消附加', description: '取消当前附加对象' },
            { name: 'setMode', title: '设置模式', description: '设置 translate/rotate/scale 模式' },
            { name: 'setEnabled', title: '启用开关', description: '启用或禁用控制器' },
            { name: 'setSpace', title: '设置空间', description: '设置 world/local 空间模式' },
            { name: 'reset', title: '重置', description: '重置控制器状态' }
        ]
    };
}
