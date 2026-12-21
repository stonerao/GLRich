export function createMetadata() {
    return {
        displayName: '路径动画',
        description: '沿路径移动的动画组件，支持循环、往返、缓动等',
        icon: '🛤️',
        category: 'animations',
        defaultConfig: {
            modelUrl: '',
            path: [
                { x: -5, y: 0, z: 0 },
                { x: 0, y: 2, z: -3 },
                { x: 5, y: 0, z: 0 },
                { x: 0, y: 2, z: 3 }
            ],
            speed: 2.0,
            loop: true,
            pingPong: false,
            autoStart: true,
            lookAtDirection: 'forward',
            showPath: true,
            pathColor: '#00ff88',
            pathWidth: 2
        },
        methods: [
            { name: 'play', title: '开始播放', description: '开始路径动画' },
            { name: 'pause', title: '暂停播放', description: '暂停路径动画' },
            { name: 'stop', title: '停止播放', description: '停止并重置路径动画' },
            {
                name: 'jumpToProgress',
                title: '跳转进度',
                description: '按进度跳转到路径位置',
                params: [
                    { name: 'progress', title: '进度(0-1)', type: 'number', required: true }
                ]
            },
            {
                name: 'jumpToPoint',
                title: '跳转点位',
                description: '跳转到指定路径点',
                params: [
                    { name: 'pointIndex', title: '点位索引', type: 'number', required: true }
                ]
            },
            {
                name: 'updateData',
                title: '更新路径数据',
                description: '批量更新路径点位数组',
                params: [
                    { name: 'data', title: '路径数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        configSchema: [
            {
                key: 'modelUrl',
                label: '模型 URL',
                type: 'asset',
                category: 'model',
                placeholder: '/models/xxx.glb',
                description: '沿路径移动的模型，支持 GLB/GLTF 格式，可从资源库选择'
            },
            {
                key: 'speed',
                label: '移动速度',
                type: 'number',
                default: 1.0,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'loop',
                label: '循环播放',
                type: 'boolean',
                default: true
            },
            {
                key: 'pingPong',
                label: '往返模式',
                type: 'boolean',
                default: false
            },
            {
                key: 'autoStart',
                label: '自动开始',
                type: 'boolean',
                default: false
            },
            {
                key: 'lookAtDirection',
                label: '朝向模式',
                type: 'select',
                default: 'forward',
                options: [
                    { label: '向前', value: 'forward' },
                    { label: '向后', value: 'backward' },
                    { label: '向上', value: 'up' },
                    { label: '向下', value: 'down' },
                    { label: '固定', value: 'fixed' }
                ]
            },
            {
                key: 'showPath',
                label: '显示路径',
                type: 'boolean',
                default: true
            },
            {
                key: 'pathColor',
                label: '路径颜色',
                type: 'color',
                default: '#00ff88'
            }
        ]
    };
}
