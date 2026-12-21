export function createMetadata() {
    return {
        displayName: '设备爆炸图',
        description: '按设备树结构从中心点向外爆炸，距离中心越远偏移越大',
        icon: '⚙️',
        category: 'effects',
        defaultConfig: {
            selectedLoaderId: '',
            selectionMode: 'level',
            explodeLevel: 1,
            selectedNodeKeys: [],
            originMode: 'sceneOrigin',
            origin: [0, 0, 0],
            baseOffset: 0,
            distanceFactor: 0.18,
            distanceExponent: 1,
            maxOffset: 30,
            axisMask: {
                x: true,
                y: true,
                z: true
            },
            animate: true,
            time: 1.2,
            delayStep: 0,
            delayMode: 'byDistance',
            easingPreset: 'quadratic-out'
        },
        methods: [
            { name: 'start', title: '开始爆炸', description: '执行设备爆炸动画' },
            { name: 'reset', title: '恢复原位', description: '恢复设备节点到初始位置' },
            { name: 'getNodeSummary', title: '获取节点摘要', description: '获取当前节点数量及状态信息' }
        ],
        events: ['start', 'reset'],
        configSchema: [
            {
                key: 'selectedLoaderId',
                label: '关联模型',
                type: 'text',
                default: '',
                hidden: true,
                readonly: true
            },
            {
                key: 'selectedNodeKeys',
                label: '节点选择',
                type: 'text',
                default: '[]',
                hidden: true,
                readonly: true
            },
            {
                key: 'selectionMode',
                label: '选择模式',
                type: 'select',
                default: 'level',
                options: [
                    { label: '按层级', value: 'level' },
                    { label: '叶子节点', value: 'leaf' },
                    { label: '自定义', value: 'custom' }
                ]
            },
            {
                key: 'explodeLevel',
                label: '爆炸层级',
                type: 'number',
                default: 1,
                min: 1,
                max: 12,
                step: 1
            },
            {
                key: 'originMode',
                label: '中心点模式',
                type: 'select',
                default: 'sceneOrigin',
                options: [
                    { label: '场景原点', value: 'sceneOrigin' },
                    { label: '模型中心', value: 'modelCenter' },
                    { label: '自定义点', value: 'custom' }
                ]
            },
            {
                key: 'origin',
                label: '中心点',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'baseOffset',
                label: '基础偏移',
                type: 'number',
                default: 0,
                min: 0,
                max: 100,
                step: 0.1
            },
            {
                key: 'distanceFactor',
                label: '距离系数',
                type: 'number',
                default: 0.18,
                min: 0,
                max: 10,
                step: 0.01
            },
            {
                key: 'distanceExponent',
                label: '距离指数',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 4,
                step: 0.1
            },
            {
                key: 'maxOffset',
                label: '最大偏移',
                type: 'number',
                default: 30,
                min: 0,
                max: 500,
                step: 0.5
            },
            {
                key: 'axisMask.x',
                label: '允许 X 轴',
                type: 'boolean',
                default: true
            },
            {
                key: 'axisMask.y',
                label: '允许 Y 轴',
                type: 'boolean',
                default: true
            },
            {
                key: 'axisMask.z',
                label: '允许 Z 轴',
                type: 'boolean',
                default: true
            },
            {
                key: 'animate',
                label: '启用动画',
                type: 'boolean',
                default: true
            },
            {
                key: 'time',
                label: '动画时长(秒)',
                type: 'number',
                default: 1.2,
                min: 0.1,
                max: 10,
                step: 0.1
            },
            {
                key: 'delayMode',
                label: '延迟模式',
                type: 'select',
                default: 'byDistance',
                options: [
                    { label: '无延迟', value: 'none' },
                    { label: '按距离', value: 'byDistance' },
                    { label: '按层级', value: 'byDepth' }
                ]
            },
            {
                key: 'delayStep',
                label: '延迟步长(ms)',
                type: 'number',
                default: 0,
                min: 0,
                max: 1000,
                step: 10
            },
            {
                key: 'easingPreset',
                label: '缓动曲线',
                type: 'select',
                default: 'quadratic-out',
                options: [
                    { label: '线性', value: 'linear' },
                    { label: '二次缓入', value: 'quadratic-in' },
                    { label: '二次缓出', value: 'quadratic-out' },
                    { label: '二次缓入缓出', value: 'quadratic-inout' },
                    { label: '三次缓出', value: 'cubic-out' },
                    { label: '三次缓入缓出', value: 'cubic-inout' },
                    { label: '弹性缓出', value: 'elastic-out' },
                    { label: '弹跳缓出', value: 'bounce-out' },
                    { label: '回弹缓出', value: 'back-out' }
                ]
            }
        ]
    };
}
