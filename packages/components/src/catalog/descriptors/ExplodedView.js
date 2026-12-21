export function createMetadata() {
    return {
        displayName: '楼层爆炸图',
        description: '楼层爆炸视图效果，支持楼层选中、高亮、动画等功能',
        icon: '🏗️',
        category: 'effects',
        defaultConfig: {
            floorMap: {},
            floorOrder: [],
            gap: 5,
            animate: true,
            time: 2,
            start: 1,
            offset: { x: 0, y: 1, z: 0 },
            direction: 'up',
            delayStep: 100,
            easingPreset: 'quadratic-out',
            highlightColor: 0x07a6ff,
            highlightIntensity: 1.5,
            selectedLoaderId: null
        },
        methods: [
            { name: 'start', title: '开始爆炸', description: '执行楼层爆炸动画' },
            { name: 'reset', title: '恢复原位', description: '恢复楼层到初始位置' },
            {
                name: 'selectFloor',
                title: '选择楼层',
                description: '选择指定楼层并高亮',
                params: [
                    { name: 'floorIndex', title: '楼层索引', type: 'number', required: true }
                ]
            },
            { name: 'deselectFloor', title: '取消楼层选择', description: '取消当前楼层高亮' },
            {
                name: 'setFloorVisible',
                title: '设置楼层显隐',
                description: '控制指定楼层是否显示',
                params: [
                    { name: 'floorIndex', title: '楼层索引', type: 'number', required: true },
                    { name: 'visible', title: '是否显示', type: 'boolean', required: true }
                ]
            },
            {
                name: 'setFloorOffset',
                title: '设置楼层偏移',
                description: '设置指定楼层偏移向量',
                params: [
                    { name: 'floorIndex', title: '楼层索引', type: 'number', required: true },
                    { name: 'offset', title: '偏移向量', type: 'object', required: true }
                ]
            },
            { name: 'getFloorIndices', title: '获取楼层索引', description: '返回当前可用楼层索引列表' }
        ],
        events: ['start', 'reset', 'selectFloor', 'deselectFloor', 'highlightFloor', 'unhighlightFloor'],
        configSchema: [
            {
                key: 'floorMap',
                label: '楼层配置',
                type: 'text',
                default: '{}',
                hidden: true,
                readonly: true
            },
            {
                key: 'floorOrder',
                label: '楼层顺序',
                type: 'text',
                default: '[]',
                hidden: true,
                readonly: true
            },
            {
                key: 'gap',
                label: '楼层间隔',
                type: 'number',
                default: 5,
                min: 0.1,
                max: 200,
                step: 0.5
            },
            {
                key: 'animate',
                label: '开启动画',
                type: 'boolean',
                default: true
            },
            {
                key: 'time',
                label: '动画时长(秒)',
                type: 'number',
                default: 2,
                min: 0.1,
                max: 10,
                step: 0.1
            },
            {
                key: 'easingPreset',
                label: '缓动曲线',
                type: 'select',
                default: 'quadratic-out',
                description: '动画缓动曲线类型，影响爆炸/复位的加速感',
                options: [
                    { label: '线性（匀速）', value: 'linear' },
                    { label: '二次方 - 渐入', value: 'quadratic-in' },
                    { label: '二次方 - 渐出（默认）', value: 'quadratic-out' },
                    { label: '二次方 - 渐入渐出', value: 'quadratic-inout' },
                    { label: '三次方 - 渐出（更强）', value: 'cubic-out' },
                    { label: '三次方 - 渐入渐出', value: 'cubic-inout' },
                    { label: '弹性 - 渐出', value: 'elastic-out' },
                    { label: '弹跳 - 渐出', value: 'bounce-out' },
                    { label: '回弹 - 渐出（轻微超出）', value: 'back-out' }
                ]
            },
            {
                key: 'start',
                label: '基准层索引',
                type: 'number',
                default: 1,
                min: 0,
                step: 1,
                description: '以哪一层为基准（该层不移动，其余层相对它偏移）'
            },
            {
                key: 'direction',
                label: '爆炸方向',
                type: 'select',
                default: 'up',
                description: '选择预设轴向，或选"自定义"后手动填写 offset 向量',
                options: [
                    { label: '向上 (Y+)', value: 'up' },
                    { label: '向下 (Y−)', value: 'down' },
                    { label: '向左 (X−)', value: 'left' },
                    { label: '向右 (X+)', value: 'right' },
                    { label: '向前 (Z+)', value: 'forward' },
                    { label: '向后 (Z−)', value: 'back' },
                    { label: '自定义向量', value: 'custom' }
                ]
            },
            {
                key: 'offset.x',
                label: '自定义方向 X',
                type: 'number',
                default: 0,
                step: 0.1,
                description: '当爆炸方向为"自定义向量"时生效'
            },
            {
                key: 'offset.y',
                label: '自定义方向 Y',
                type: 'number',
                default: 1,
                step: 0.1,
                description: '当爆炸方向为"自定义向量"时生效'
            },
            {
                key: 'offset.z',
                label: '自定义方向 Z',
                type: 'number',
                default: 0,
                step: 0.1,
                description: '当爆炸方向为"自定义向量"时生效'
            },
            {
                key: 'delayStep',
                label: '延迟步长(ms)',
                type: 'number',
                default: 100,
                min: 0,
                max: 1000,
                step: 10,
                description: '每层动画之间的延迟间隔，设为 0 则所有层同时爆炸'
            },
            {
                key: 'highlightColor',
                label: '高亮颜色',
                type: 'color',
                default: '#07A6FF'
            },
            {
                key: 'highlightIntensity',
                label: '高亮强度',
                type: 'number',
                default: 1.5,
                min: 0,
                max: 5,
                step: 0.1
            }
        ]
    };
}
