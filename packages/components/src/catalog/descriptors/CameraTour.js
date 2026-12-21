export function createMetadata() {
    return {
        displayName: '定点漫游',
        description: '基于多个视角配置自动进行相机巡游，支持循环、暂停、恢复与动态切换视角列表',
        icon: '🎥',
        category: 'animations',
        defaultConfig: {
            enabled: false,
            views: [],
            loop: 1,
            duration: 2000,
            easing: 'easeInOutQuad',
            autoStart: false,
            startIndex: 0,
            useViewType: true,
            syncNearFar: false,
            viewSource: 'sceneUserData'
        },
        configSchema: [
            {
                key: 'enabled',
                label: '启用',
                type: 'boolean',
                default: false
            },
            {
                key: 'views',
                label: '视角列表 (JSON)',
                type: 'json',
                description: '结构参考视角管理器：[{position,target,cameraType,fov|zoom}]'
            },
            {
                key: 'viewSource',
                label: '视角来源',
                type: 'select',
                default: 'sceneUserData',
                options: [
                    { label: '场景视角管理数据', value: 'sceneUserData' },
                    { label: '组件配置视角', value: 'config' }
                ]
            },
            {
                key: 'loop',
                label: '循环次数',
                type: 'number',
                default: 1,
                min: 0,
                max: 5,
                step: 1,
                description: '0 表示无限循环，1-5 表示固定循环次数'
            },
            {
                key: 'duration',
                label: '每段时长(ms)',
                type: 'number',
                default: 2000,
                min: 0,
                max: 600000,
                step: 100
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
                key: 'autoStart',
                label: '自动开始',
                type: 'boolean',
                default: false
            },
            {
                key: 'startIndex',
                label: '起始视角索引',
                type: 'number',
                default: 0,
                min: 0,
                max: 999,
                step: 1
            },
            {
                key: 'useViewType',
                label: '按视角切相机类型',
                type: 'boolean',
                default: true
            },
            {
                key: 'syncNearFar',
                label: '同步 near/far',
                type: 'boolean',
                default: false
            }
        ],
        methods: [
            { name: 'start', title: '开始漫游', description: '启动定点漫游' },
            { name: 'pause', title: '暂停漫游', description: '暂停当前漫游进度' },
            { name: 'resume', title: '继续漫游', description: '从暂停位置继续漫游' },
            {
                name: 'stop',
                title: '停止漫游',
                description: '停止漫游，可选复位到起始视角',
                params: [
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            },
            {
                name: 'setViews',
                title: '设置视角列表',
                description: '更新漫游视角数据',
                params: [
                    { name: 'views', title: '视角列表', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            },
            {
                name: 'setEnabled',
                title: '启用/禁用漫游',
                description: '控制组件是否可用',
                params: [
                    { name: 'enabled', title: '启用状态', type: 'boolean', required: false }
                ]
            },
            { name: 'activate', title: '激活漫游模式', description: '切换到漫游控制模式' },
            { name: 'deactivate', title: '退出漫游模式', description: '退出漫游控制模式' }
        ],
        events: [
            'start',
            'pause',
            'resume',
            'stop',
            'setViews',
            'activate',
            'deactivate',
            'setEnabled'
        ]
    };
}
