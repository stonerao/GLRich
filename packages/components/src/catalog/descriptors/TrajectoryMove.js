export function createMetadata() {
    return {
        displayName: '轨迹移动',
        description: '在编辑器中拾取点位作为路线，驱动物体（模型/图片）沿路线前进并始终朝向前方',
        icon: '🚶',
        category: 'animations',
        defaultConfig: {
            assetType: 'model',
            modelUrl: '',
            imageUrl: '',
            fitEnabled: true,
            fitSize: 1,
            modelScale: 1,
            points: [
                { x: 0, y: 0, z: 0 },
                { x: -50, y: 50, z: 100 }
            ],
            speed: 2.0,
            loop: true,
            autoStart: true,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
        },
        methods: [
            { name: 'play', title: '开始移动', description: '开始轨迹移动' },
            { name: 'stop', title: '停止移动', description: '停止轨迹移动并复位' },
            {
                name: 'updateData',
                title: '更新轨迹点位',
                description: '批量更新轨迹点位数据',
                params: [
                    { name: 'data', title: '轨迹点位数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        configSchema: [
            {
                key: 'assetType',
                label: '移动对象类型',
                type: 'select',
                default: 'model',
                options: [
                    { label: '模型', value: 'model' },
                    { label: '图片', value: 'image' }
                ]
            },
            {
                key: 'modelUrl',
                label: '模型 URL',
                type: 'asset',
                category: 'model',
                placeholder: '/models/xxx.glb',
                description: 'assetType=model 时生效，支持 GLB/GLTF，可从资源库选择'
            },
            {
                key: 'imageUrl',
                label: '图片 URL',
                type: 'asset',
                category: 'image',
                placeholder: '/images/xxx.png',
                description: 'assetType=image 时生效，可从资源库选择'
            },
            {
                key: 'fitEnabled',
                label: '模型自适应大小',
                type: 'boolean',
                default: true,
                description: 'assetType=model 时生效：按包围盒最大边将模型适配到目标尺寸'
            },
            {
                key: 'fitSize',
                label: '目标尺寸（最大边）',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 1000,
                step: 0.01,
                description: '默认 1：模型最大边会被缩放到 1 个世界单位'
            },
            {
                key: 'modelScale',
                label: '模型缩放（额外）',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 1000,
                step: 0.01,
                description: '在自适应之后再额外乘以该缩放倍数；默认 1'
            },
            {
                key: 'points',
                label: '路线点位 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '支持 [[x,y,z], ...] 或 [{"x":0,"y":0,"z":0}, ...]；也可在画布中拾取追加',
                placeholder: '[\n  [0, 0, 0],\n  [5, 0, 0],\n  [5, 0, 5]\n]'
            },
            {
                key: 'speed',
                label: '移动速度',
                type: 'number',
                default: 2.0,
                min: 0,
                max: 100,
                step: 0.1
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
            }
        ]
    };
}
