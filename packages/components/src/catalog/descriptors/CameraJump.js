export function createMetadata() {
    return {
        displayName: '视角跳转',
        description: '将相机跳转到指定 Mesh、标签或点位，支持距离、方向、速度与缓动配置',
        icon: '🎯',
        category: 'animations',
        defaultConfig: {
            targetType: 'mesh',
            distance: 8,
            direction: { x: 1, y: 0.35, z: 1 },
            duration: 1200,
            speed: 1,
            easing: 'easeInOutQuad',
            autoLookAt: true,
            autoStart: false,
            meshTarget: {
                componentId: '',
                meshName: '',
                nodePath: '',
                includeChildren: true
            },
            labelTarget: {
                componentId: '',
                labelId: ''
            },
            pointTarget: {
                source: 'manual',
                pointId: '',
                position: { x: 0, y: 0, z: 0 }
            }
        },
        configSchema: [
            {
                key: 'targetType',
                label: '跳转目标',
                type: 'select',
                default: 'mesh',
                options: [
                    { label: 'Mesh', value: 'mesh' },
                    { label: '标签', value: 'label' },
                    { label: '点位', value: 'point' }
                ]
            },
            {
                key: 'meshTarget.componentId',
                label: 'Mesh 绑定组件',
                type: 'select',
                default: '',
                options: []
            },
            {
                key: 'meshTarget.meshName',
                label: '目标 Mesh',
                type: 'select',
                default: '',
                options: []
            },
            {
                key: 'labelTarget.componentId',
                label: '标签绑定组件',
                type: 'select',
                default: '',
                options: []
            },
            {
                key: 'labelTarget.labelId',
                label: '目标标签',
                type: 'select',
                default: '',
                options: []
            },
            {
                key: 'pointTarget.source',
                label: '点位来源',
                type: 'select',
                default: 'manual',
                options: [
                    { label: '手动填写', value: 'manual' },
                    { label: '点位管理器', value: 'manager' }
                ]
            },
            {
                key: 'pointTarget.pointId',
                label: '管理器点位',
                type: 'select',
                default: '',
                options: []
            },
            {
                key: 'pointTarget.position.x',
                label: '手动点位 X',
                type: 'number',
                default: 0,
                step: 0.1
            },
            {
                key: 'pointTarget.position.y',
                label: '手动点位 Y',
                type: 'number',
                default: 0,
                step: 0.1
            },
            {
                key: 'pointTarget.position.z',
                label: '手动点位 Z',
                type: 'number',
                default: 0,
                step: 0.1
            },
            {
                key: 'distance',
                label: '相机距离',
                type: 'number',
                default: 8,
                min: 0.1,
                max: 2000,
                step: 0.1
            },
            {
                key: 'direction.x',
                label: '方向 X',
                type: 'number',
                default: 1,
                step: 0.1
            },
            {
                key: 'direction.y',
                label: '方向 Y',
                type: 'number',
                default: 0.35,
                step: 0.1
            },
            {
                key: 'direction.z',
                label: '方向 Z',
                type: 'number',
                default: 1,
                step: 0.1
            },
            {
                key: 'duration',
                label: '时长(ms)',
                type: 'number',
                default: 1200,
                min: 0,
                max: 600000,
                step: 100
            },
            {
                key: 'speed',
                label: '速度(单位/秒)',
                type: 'number',
                default: 1,
                min: 0,
                max: 1000,
                step: 0.1,
                description: '大于 0 时按速度计算时长；为 0 时使用固定时长'
            },
            {
                key: 'easing',
                label: '缓动函数',
                type: 'select',
                default: 'easeInOutQuad',
                options: [
                    { label: 'linear', value: 'linear' },
                    { label: 'easeInQuad', value: 'easeInQuad' },
                    { label: 'easeOutQuad', value: 'easeOutQuad' },
                    { label: 'easeInOutQuad', value: 'easeInOutQuad' },
                    { label: 'easeInCubic', value: 'easeInCubic' },
                    { label: 'easeOutCubic', value: 'easeOutCubic' },
                    { label: 'easeInOutCubic', value: 'easeInOutCubic' }
                ]
            },
            {
                key: 'autoLookAt',
                label: '自动看向目标',
                type: 'boolean',
                default: true
            },
            {
                key: 'autoStart',
                label: '自动执行',
                type: 'boolean',
                default: false
            }
        ],
        methods: [
            {
                name: 'jump',
                title: '执行跳转',
                description: '按当前配置或传入配置执行相机跳转',
                params: [
                    { name: 'customConfig', title: '跳转配置', type: 'object', required: false }
                ]
            },
            {
                name: 'jumpToMesh',
                title: '跳转到模型节点',
                description: '按模型组件和网格名称执行跳转',
                params: [
                    { name: 'payload', title: '目标参数', type: 'object', required: false, defaultValue: {} }
                ]
            },
            {
                name: 'jumpToLabel',
                title: '跳转到标签',
                description: '按标签组件和标签ID执行跳转',
                params: [
                    { name: 'payload', title: '目标参数', type: 'object', required: false, defaultValue: {} }
                ]
            },
            {
                name: 'jumpToPoint',
                title: '跳转到点位',
                description: '按点位参数执行跳转',
                params: [
                    { name: 'payload', title: '目标参数', type: 'object', required: false, defaultValue: {} }
                ]
            },
            { name: 'stop', title: '停止跳转', description: '停止当前跳转动画' },
            { name: 'getLastJumpError', title: '获取最后错误', description: '读取最近一次跳转错误信息' }
        ],
        events: [
            'jump',
            'jumpToMesh',
            'jumpToLabel',
            'jumpToPoint',
            'stop'
        ]
    };
}
