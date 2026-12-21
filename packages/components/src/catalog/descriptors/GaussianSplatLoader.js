export function createMetadata() {
    return {
        displayName: '高斯泼溅',
        description: '加载 PLY / SPLAT / KSPLAT / SPZ 高斯泼溅资源',
        icon: '☁',
        category: 'loaders',
        defaultConfig: {
            url: '',
            format: '',
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: 1,
            splatScale: 1,
            pointCloudMode: false,
            antialiased: false,
            kernel2DSize: 0.3,
            gpuAcceleratedSort: false,
            sharedMemoryForWorkers: false,
            integerBasedSort: true,
            progressiveLoad: false,
            freeIntermediateSplatData: false,
            optimizeSplatData: true,
            focalAdjustment: 1.0,
            splatAlphaRemovalThreshold: 1,
            renderMode: '3d',
            sphericalHarmonicsDegree: 0
        },
        methods: [
            { name: 'reload', title: '重新加载', description: '重新加载高斯泼溅资源' },
            { name: 'diagnose', title: '诊断', description: '输出当前加载状态诊断信息' },
            { name: 'getSplatCount', title: '获取点数量', description: '返回当前泼溅点数量' },
            { name: 'getBounds', title: '获取包围盒', description: '返回当前资源包围盒信息' }
        ],
        configSchema: [
            {
                key: 'url',
                label: '资源 URL',
                type: 'asset',
                category: 'splat',
                required: true,
                placeholder: '/assets/demo.ksplat',
                description: '支持 PLY、SPLAT、KSPLAT、SPZ'
            },
            {
                key: 'format',
                label: '格式提示',
                type: 'select',
                default: '',
                options: [
                    { label: '自动识别', value: '' },
                    { label: 'PLY', value: 'ply' },
                    { label: 'SPLAT', value: 'splat' },
                    { label: 'KSPLAT', value: 'ksplat' },
                    { label: 'SPZ', value: 'spz' }
                ]
            },
            {
                key: 'position',
                label: '位置',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'rotation',
                label: '旋转',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'scale',
                label: '缩放',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.01
            },
            {
                key: 'splatScale',
                label: '泼溅缩放',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 10,
                step: 0.01
            },
            {
                key: 'pointCloudMode',
                label: '点云模式',
                type: 'boolean',
                default: false
            },
            {
                key: 'renderMode',
                label: '渲染模式',
                type: 'select',
                default: '3d',
                options: [
                    { label: '3D', value: '3d' },
                    { label: '2D', value: '2d' }
                ]
            },
            {
                key: 'antialiased',
                label: '抗锯齿补偿',
                type: 'boolean',
                default: false
            },
            {
                key: 'kernel2DSize',
                label: '2D Kernel',
                type: 'number',
                default: 0.3,
                min: 0,
                max: 2,
                step: 0.01
            },
            {
                key: 'focalAdjustment',
                label: '焦距修正',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 5,
                step: 0.01
            },
            {
                key: 'sphericalHarmonicsDegree',
                label: '球谐阶数',
                type: 'select',
                default: 0,
                options: [
                    { label: '0', value: 0 },
                    { label: '1', value: 1 },
                    { label: '2', value: 2 }
                ]
            },
            {
                key: 'splatAlphaRemovalThreshold',
                label: 'Alpha 阈值',
                type: 'number',
                default: 1,
                min: 0,
                max: 255,
                step: 1
            },
            {
                key: 'progressiveLoad',
                label: '渐进加载',
                type: 'boolean',
                default: false
            },
            {
                key: 'gpuAcceleratedSort',
                label: 'GPU 排序',
                type: 'boolean',
                default: false
            },
            {
                key: 'sharedMemoryForWorkers',
                label: '共享内存排序',
                type: 'boolean',
                default: false
            }
        ]
    };
}
