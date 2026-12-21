export function createMetadata() {
    return {
        displayName: '多轨迹路径动画',
        description: '支持加载模型并在多条路径上进行实例化渲染的动画组件',
        icon: '🚗',
        category: 'animations',
        defaultConfig: {
            modelUrl: '',
            paths: [
                {
                    id: 'path_1',
                    data: [
                        [-10, 0, -5],
                        [0, 0, -5],
                        [10, 0, -5]
                    ]
                },
                {
                    id: 'path_2',
                    data: [
                        [-10, 0, 5],
                        [0, 0, 5],
                        [10, 0, 5]
                    ]
                }
            ],
            vehiclesPerPath: 3,
            scale: [1, 1, 1],
            instancedScale: [2, 2, 2],
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            speed: 5,
            loop: true,
            autoStart: true,
            lookAtDirection: 'forward',
            showPath: true,
            pathColor: '#ffaa00'
        },
        methods: [
            { name: 'play', title: '开始播放', description: '开始多路径动画' },
            { name: 'pause', title: '暂停播放', description: '暂停多路径动画' },
            { name: 'stop', title: '停止播放', description: '停止多路径动画' },
            {
                name: 'updateData',
                title: '更新路径数据',
                description: '批量更新多路径数据',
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
                required: true,
                placeholder: '/models/vehicle.glb',
                description: '支持 GLB/GLTF 格式模型，可从资源库选择'
            },
            {
                key: 'paths',
                label: '路径数据列表',
                type: 'json',
                description: '通过弹窗统一管理路径与点位，点击保存后整体更新路径数据。',
                placeholder: '{\n  "points": [\n    {"id": 1, "name": "点位0", "position": {"x": 0, "y": 0, "z": 0}}\n  ]\n}'
            },
            {
                key: 'instancedScale',
                label: '实例模型缩放',
                type: 'vector3',
                default: [2, 2, 2]
            },
            {
                key: 'vehiclesPerPath',
                label: '每条路径车辆数',
                type: 'number',
                default: 5,
                min: 1,
                max: 50,
                step: 1
            },
            {
                key: 'speed',
                label: '移动速度',
                type: 'number',
                default: 10,
                min: 0.1,
                max: 100,
                step: 1
            },
            {
                key: 'lookAtDirection',
                label: '朝向模式',
                type: 'select',
                default: 'forward',
                options: [
                    { label: '前进方向', value: 'forward' },
                    { label: '后退方向', value: 'backward' },
                    { label: '固定朝向', value: 'fixed' }
                ]
            },
            {
                key: 'loop',
                label: '循环',
                type: 'boolean',
                default: true
            },
            {
                key: 'autoStart',
                label: '自动开始',
                type: 'boolean',
                default: true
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
                default: '#ffaa00'
            }
        ]
    };
}
