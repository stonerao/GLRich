export function createMetadata() {
    return {
        displayName: 'HDR 环境贴图',
        description: '加载 HDR 环境贴图，可作为 environment/background',
        icon: '🌅',
        category: 'loaders',
        defaultConfig: {
            url: '',
            asEnvironment: true,
            asBackground: true,
            intensity: 1.0,
            backgroundIntensity: 1.0
        },
        methods: [
            { name: 'setIntensity', title: '设置环境强度', description: '设置 HDR 环境强度' },
            { name: 'setBackgroundIntensity', title: '设置背景强度', description: '设置 HDR 背景强度' },
            { name: 'setAsEnvironment', title: '环境开关', description: '是否作为环境贴图使用' },
            { name: 'setAsBackground', title: '背景开关', description: '是否作为背景使用' },
            { name: 'getTexture', title: '获取纹理', description: '返回当前 HDR 纹理对象' }
        ],
        configSchema: [
            {
                key: 'url',
                label: 'HDR URL',
                type: 'asset',
                category: 'hdr',
                required: true,
                placeholder: '/textures/studio.hdr',
                description: '点击选择资源库中的 HDR 文件'
            },
            {
                key: 'asEnvironment',
                label: '作为环境贴图',
                type: 'boolean',
                default: true
            },
            {
                key: 'asBackground',
                label: '作为背景',
                type: 'boolean',
                default: true
            },
            {
                key: 'intensity',
                label: '环境强度',
                type: 'number',
                default: 1.0,
                min: 0,
                max: 5,
                step: 0.1
            },
            {
                key: 'backgroundIntensity',
                label: '背景强度',
                type: 'number',
                default: 1.0,
                min: 0,
                max: 5,
                step: 0.1
            }
        ]
    };
}
