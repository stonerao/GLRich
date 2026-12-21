export function createMetadata() {
    return {
        displayName: '后期处理',
        description: '统一管理 Bloom、SSR、GTAO、SAO、SSAO、Pixel、DOF、Sobel、FXAA 等后期效果',
        icon: '✨',
        category: 'effects',
        defaultConfig: {
            enabled: true,
            samples: 0,
            overlayLayer: null,
            dynamicLayer: null,
            backgroundLayer: null,
            cacheStaticScene: false,
            grading: { enabled: false, warmth: 0, saturation: 1, contrast: 1 },
            pipeline: ['render', 'gtao', 'ssao', 'sao', 'ssr', 'bloom', 'dof', 'sobel', 'pixel', 'fxaa', 'output'],
            sobel: {
                enabled: false
            },
            ssr: {
                enabled: false,
                resolutionScale: 0.5,
                thickness: 0.018,
                infiniteThick: false,
                fresnel: true,
                distanceAttenuation: true,
                maxDistance: 0.1,
                bouncing: false,
                output: 0,
                opacity: 1,
                blur: true,
                groundReflector: null,
                selects: null
            },
            bloom: {
                enabled: false,
                threshold: 0,
                strength: 1,
                radius: 0,
                exposure: 1
            },
            gtao: {
                enabled: false,
                radius: 0.5,
                distanceExponent: 2,
                thickness: 10,
                scale: 1,
                samples: 16,
                distanceFallOff: 1,
                output: 0
            },
            sao: {
                enabled: false,
                output: 0,
                saoBias: 0.5,
                saoIntensity: 0.18,
                saoScale: 1,
                saoKernelRadius: 100,
                saoMinResolution: 0,
                saoBlur: true,
                saoBlurRadius: 8,
                saoBlurStdDev: 4,
                saoBlurDepthCutoff: 0.01
            },
            ssao: {
                enabled: false,
                kernelRadius: 8,
                minDistance: 0.005,
                maxDistance: 0.1,
                output: 0
            },
            dof: {
                enabled: false,
                focus: 1,
                aperture: 0.025,
                maxblur: 0.01
            },
            pixel: {
                enabled: false,
                pixelSize: 6
            },
            fxaa: {
                enabled: false
            }
        },
        methods: [
            { name: 'setVisualPreset', title: '设置画面预设', description: 'original/neutral/daylight；可显式选择 alumina 受信配置以应用共同分层和采样参数', params: [{ name: 'preset', type: 'string', required: true }, { name: 'options', type: 'object', required: false }] },
            { name: 'invalidate', title: '刷新静态画面', description: '模型、材质、灯光或业务状态变化后重绘主场景缓存' },
            { name: 'enable', title: '启用后期', description: '启用后期处理' },
            { name: 'disable', title: '禁用后期', description: '禁用后期处理' },
            { name: 'toggleEnabled', title: '切换后期开关', description: '切换后期处理开关' },
            { name: 'setEnabled', title: '设置后期开关', description: '设置后期处理启用状态' },
            { name: 'toggleBloom', title: 'Bloom 开关', description: '切换 Bloom 效果' },
            { name: 'toggleSSR', title: 'SSR 开关', description: '切换 SSR 效果' },
            { name: 'toggleGTAO', title: 'GTAO 开关', description: '切换 GTAO 效果' },
            { name: 'toggleSAO', title: 'SAO 开关', description: '切换 SAO 效果' },
            { name: 'toggleSSAO', title: 'SSAO 开关', description: '切换 SSAO 效果' },
            { name: 'toggleDOF', title: '景深开关', description: '切换景深效果' },
            { name: 'toggleSobel', title: '描边开关', description: '切换 Sobel 描边效果' },
            { name: 'togglePixel', title: '像素化开关', description: '切换像素化效果' },
            { name: 'toggleFXAA', title: 'FXAA 开关', description: '切换 FXAA 抗锯齿效果' }
        ],
        events: [
            'enable',
            'disable',
            'toggleEnabled',
            'setEnabled',
            'toggleBloom',
            'toggleSSR',
            'toggleGTAO',
            'toggleSAO',
            'toggleSSAO',
            'toggleDOF',
            'toggleSobel',
            'togglePixel',
            'toggleFXAA'
        ],
        configSchema: [
            { key: 'cacheStaticScene', type: 'boolean', label: '静态场景缓存' },
            { key: 'samples', type: 'number', label: '场景采样数', min: 0, max: 8 },
            { key: 'overlayLayer', type: 'number', label: '业务叠加层', min: 0, max: 31 },
            { key: 'dynamicLayer', type: 'number', label: '动态水面层', min: 0, max: 31 },
            { key: 'backgroundLayer', type: 'number', label: '天空层', min: 0, max: 31 },
            { key: 'grading.enabled', type: 'boolean', label: '启用色彩分级' },
            { key: 'grading.warmth', type: 'number', label: '冷暖', min: -1, max: 1 },
            { key: 'grading.saturation', type: 'number', label: '饱和度', min: 0, max: 2 },
            { key: 'grading.contrast', type: 'number', label: '对比度', min: 0, max: 2 },
            {
                key: 'pipeline',
                label: '后期链路',
                type: 'text',
                default: '[]',
                hidden: true,
                readonly: true
            },
            {
                key: 'enabled',
                label: '启用后期处理',
                type: 'boolean',
                default: true
            },
            {
                key: 'gtao.enabled',
                label: '启用 GTAO',
                type: 'boolean',
                default: false
            },
            {
                key: 'gtao.radius',
                label: 'GTAO 半径',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 5,
                step: 0.05
            },
            {
                key: 'gtao.distanceExponent',
                label: 'GTAO 距离指数',
                type: 'number',
                default: 2,
                min: 0.1,
                max: 8,
                step: 0.1
            },
            {
                key: 'gtao.thickness',
                label: 'GTAO 厚度',
                type: 'number',
                default: 10,
                min: 0,
                max: 50,
                step: 0.5
            },
            {
                key: 'gtao.scale',
                label: 'GTAO 强度',
                type: 'number',
                default: 1,
                min: 0,
                max: 5,
                step: 0.1
            },
            {
                key: 'gtao.samples',
                label: 'GTAO 采样数',
                type: 'number',
                default: 16,
                min: 1,
                max: 64,
                step: 1
            },
            {
                key: 'gtao.distanceFallOff',
                label: 'GTAO 衰减',
                type: 'number',
                default: 1,
                min: 0,
                max: 5,
                step: 0.1
            },
            {
                key: 'gtao.output',
                label: 'GTAO 输出',
                type: 'select',
                default: 0,
                options: [
                    { label: '材质 AO', value: 0 },
                    { label: '混合 AO', value: 1 },
                    { label: '仅漫反射', value: 2 },
                    { label: '仅 AO', value: 3 }
                ]
            },
            {
                key: 'ssao.enabled',
                label: '启用 SSAO',
                type: 'boolean',
                default: false
            },
            {
                key: 'ssao.kernelRadius',
                label: 'SSAO 半径',
                type: 'number',
                default: 8,
                min: 1,
                max: 32,
                step: 1
            },
            {
                key: 'ssao.minDistance',
                label: 'SSAO 最小距离',
                type: 'number',
                default: 0.005,
                min: 0,
                max: 1,
                step: 0.001
            },
            {
                key: 'ssao.maxDistance',
                label: 'SSAO 最大距离',
                type: 'number',
                default: 0.1,
                min: 0,
                max: 5,
                step: 0.01
            },
            {
                key: 'ssao.output',
                label: 'SSAO 输出',
                type: 'select',
                default: 0,
                options: [
                    { label: '默认', value: 0 },
                    { label: '仅 SSAO', value: 1 },
                    { label: '仅模糊', value: 2 },
                    { label: '深度', value: 3 },
                    { label: '法线', value: 4 }
                ]
            },
            {
                key: 'sao.enabled',
                label: '启用 SAO',
                type: 'boolean',
                default: false
            },
            {
                key: 'sao.output',
                label: 'SAO 输出',
                type: 'select',
                default: 0,
                options: [
                    { label: '默认', value: 0 },
                    { label: '仅 SAO', value: 1 },
                    { label: '法线', value: 2 }
                ]
            },
            {
                key: 'sao.saoBias',
                label: 'SAO 偏移',
                type: 'number',
                default: 0.5,
                min: 0,
                max: 5,
                step: 0.01
            },
            {
                key: 'sao.saoIntensity',
                label: 'SAO 强度',
                type: 'number',
                default: 0.18,
                min: 0,
                max: 2,
                step: 0.01
            },
            {
                key: 'sao.saoScale',
                label: 'SAO 缩放',
                type: 'number',
                default: 1,
                min: 0,
                max: 5,
                step: 0.1
            },
            {
                key: 'sao.saoKernelRadius',
                label: 'SAO 半径',
                type: 'number',
                default: 100,
                min: 1,
                max: 256,
                step: 1
            },
            {
                key: 'sao.saoMinResolution',
                label: 'SAO 最小分辨率',
                type: 'number',
                default: 0,
                min: 0,
                max: 1,
                step: 0.001
            },
            {
                key: 'sao.saoBlur',
                label: 'SAO 模糊',
                type: 'boolean',
                default: true
            },
            {
                key: 'sao.saoBlurRadius',
                label: 'SAO 模糊半径',
                type: 'number',
                default: 8,
                min: 0,
                max: 32,
                step: 1
            },
            {
                key: 'sao.saoBlurStdDev',
                label: 'SAO 模糊标准差',
                type: 'number',
                default: 4,
                min: 0,
                max: 32,
                step: 0.1
            },
            {
                key: 'sao.saoBlurDepthCutoff',
                label: 'SAO 深度裁切',
                type: 'number',
                default: 0.01,
                min: 0,
                max: 1,
                step: 0.001
            },
            {
                key: 'ssr.enabled',
                label: '启用 SSR',
                type: 'boolean',
                default: false
            },
            {
                key: 'ssr.resolutionScale',
                label: 'SSR 分辨率缩放',
                type: 'number',
                default: 0.5,
                min: 0.1,
                max: 1,
                step: 0.05
            },
            {
                key: 'ssr.thickness',
                label: 'SSR 厚度',
                type: 'number',
                default: 0.018,
                min: 0,
                max: 1,
                step: 0.001
            },
            {
                key: 'ssr.infiniteThick',
                label: 'SSR 无限厚度',
                type: 'boolean',
                default: false
            },
            {
                key: 'ssr.fresnel',
                label: 'SSR 菲涅尔',
                type: 'boolean',
                default: true
            },
            {
                key: 'ssr.distanceAttenuation',
                label: 'SSR 距离衰减',
                type: 'boolean',
                default: true
            },
            {
                key: 'ssr.maxDistance',
                label: 'SSR 最大距离',
                type: 'number',
                default: 0.1,
                min: 0,
                max: 5,
                step: 0.01
            },
            {
                key: 'ssr.bouncing',
                label: 'SSR 多次反射',
                type: 'boolean',
                default: false
            },
            {
                key: 'ssr.output',
                label: 'SSR 输出',
                type: 'select',
                default: 0,
                options: [
                    { label: '默认', value: 0 },
                    { label: '仅 SSR', value: 1 },
                    { label: 'Beauty', value: 3 },
                    { label: 'Depth', value: 4 },
                    { label: 'Normal', value: 5 },
                    { label: 'Metalness', value: 7 }
                ]
            },
            {
                key: 'ssr.opacity',
                label: 'SSR 不透明度',
                type: 'number',
                default: 1,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'ssr.blur',
                label: 'SSR 模糊',
                type: 'boolean',
                default: true
            },
            {
                key: 'bloom.enabled',
                label: '启用 Bloom',
                type: 'boolean',
                default: false
            },
            {
                key: 'bloom.threshold',
                label: 'Bloom 阈值',
                type: 'number',
                default: 0,
                min: 0,
                max: 2,
                step: 0.01
            },
            {
                key: 'bloom.strength',
                label: 'Bloom 强度',
                type: 'number',
                default: 1,
                min: 0,
                max: 10,
                step: 0.1
            },
            {
                key: 'bloom.radius',
                label: 'Bloom 半径',
                type: 'number',
                default: 0,
                min: 0,
                max: 2,
                step: 0.01
            },
            {
                key: 'bloom.exposure',
                label: 'Bloom 曝光',
                type: 'number',
                default: 1,
                min: 0,
                max: 3,
                step: 0.05
            },
            {
                key: 'dof.enabled',
                label: '启用 DOF',
                type: 'boolean',
                default: false
            },
            {
                key: 'dof.focus',
                label: 'DOF 焦点距离',
                type: 'number',
                default: 1,
                min: 0,
                max: 5000,
                step: 0.1
            },
            {
                key: 'dof.aperture',
                label: 'DOF 光圈',
                type: 'number',
                default: 0.025,
                min: 0,
                max: 0.2,
                step: 0.001
            },
            {
                key: 'dof.maxblur',
                label: 'DOF 最大模糊',
                type: 'number',
                default: 0.01,
                min: 0,
                max: 0.1,
                step: 0.001
            },
            {
                key: 'sobel.enabled',
                label: '启用 Sobel',
                type: 'boolean',
                default: false
            },
            {
                key: 'pixel.enabled',
                label: '启用像素化',
                type: 'boolean',
                default: false
            },
            {
                key: 'pixel.pixelSize',
                label: '像素尺寸',
                type: 'number',
                default: 6,
                min: 1,
                max: 64,
                step: 1
            },
            {
                key: 'fxaa.enabled',
                label: '启用 FXAA',
                type: 'boolean',
                default: false
            }
        ]
    };
}
