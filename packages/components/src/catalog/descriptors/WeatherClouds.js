import { createSkyConfig } from '../defaults/WeatherCloudsSky.js';

export function createMetadata() {
    return {
        displayName: '天气云层',
        description: '网格云、共享主后期体积云与源晴空流云；单场景渲染循环驱动。',
        icon: '☁️',
        category: 'effects',
        defaultConfig: {
            name: 'weather-clouds',
            enabled: true,
            preset: 'cloudy',
            renderMode: 'mesh',
            sky: createSkyConfig(),
            followCamera: false,
            followCameraY: false,
            height: 120,
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: 1,
            radius: 480,
            thickness: 60,
            layerCount: 8,
            segments: 96,
            coverage: 0.58,
            opacity: 0.82,
            density: 1.0,
            softness: 0.22,
            noiseScale: 155,
            horizonFade: 0.2,
            evolutionSpeed: 0.04,
            shapeContrast: 1.05,
            lightIntensity: 1.0,
            cloudColor: '#f2f6fb',
            shadowColor: '#8795aa',
            sunColor: '#fff2ce',
            sunDirection: [0.35, 0.76, 0.25],
            wind: {
                direction: [1, 0.2],
                speed: 0.052
            },
            postProcessing: {
                enabled: false,
                maxDistance: 3000,
                steps: 18
            }
        },
        methods: [
            { name: 'setAnimationTime', title: '设置云层时刻', description: '统一时钟秒数；null 恢复内部时钟' },
            { name: 'setAnimationPaused', title: '冻结云层时钟' },
            { name: 'getAnimationState', title: '获取完整云层时钟' },
            { name: 'restoreAnimationState', title: '恢复完整云层时钟' },
            { name: 'setSkyEnvironmentIntensity', title: '设置晴空环境强度', description: '只调整拥有的环境亮度，不重建 PMREM' },
            { name: 'setPreset', title: '设置云层预设', description: '设置 clear/scattered/cloudy/overcast/storm 云层预设' },
            { name: 'setCoverage', title: '设置云量', description: '设置云层覆盖率 0-1' },
            { name: 'setWindSpeed', title: '设置风速', description: '设置云层流动速度' },
            { name: 'setSunDirection', title: '设置太阳方向', description: '设置云层高光方向' },
            { name: 'enable', title: '启用云层', description: '显示并更新云层效果' },
            { name: 'disable', title: '禁用云层', description: '隐藏云层效果' },
            { name: 'getCloudInfo', title: '获取云层信息', description: '返回当前云层运行状态' }
        ],
        configSchema: [
            {
                key: 'enabled',
                label: '启用云层',
                type: 'boolean',
                default: true
            },
            {
                key: 'preset',
                label: '云层预设',
                type: 'select',
                default: 'cloudy',
                options: [
                    { label: '晴朗', value: 'clear' },
                    { label: '少云', value: 'scattered' },
                    { label: '多云', value: 'cloudy' },
                    { label: '阴天', value: 'overcast' },
                    { label: '暴风云', value: 'storm' }
                ]
            },
            {
                key: 'renderMode',
                label: '渲染模式',
                type: 'select',
                default: 'mesh',
                options: [
                    { label: '网格云层', value: 'mesh' },
                    { label: '后期体积云', value: 'postprocess' },
                    { label: '晴空流云与环境', value: 'sky' }
                ],
                description: '体积云加入场景唯一后期链；晴空模式使用分片缓存和共享环境光，不创建独立渲染循环。'
            },
            {
                key: 'postProcessing.enabled',
                label: '启用后期体积云',
                type: 'boolean',
                default: false,
                description: '默认关闭。开启后作为场景渲染服务的后期阶段，兼容主后期处理组件。'
            },
            { key: 'sky.layer', type: 'number', label: '天空层', min: 0, max: 31 },
            { key: 'sky.pixelRatioMode', type: 'select', label: '天空纹理采样', default: 'physical', options: [{ label: '物理纹理尺寸', value: 'physical' }, { label: '源铝厂像素比', value: 'renderer' }], description: '源铝厂模式随渲染器像素比采样，用于还原原项目云形；普通项目保持物理纹理尺寸。' },
            { key: 'sky.environmentIntensity', type: 'number', label: '晴空环境光强度', min: 0, max: 4 },
            { key: 'sky.pmrem.sigma', type: 'number', control: 'input', label: '环境模糊 sigma', default: 0.035, min: 0, step: 0.005 },
            { key: 'sky.pmrem.near', type: 'number', control: 'input', label: '环境采样近面', default: 0.1, min: 0.001, step: 0.01 },
            { key: 'sky.pmrem.far', type: 'number', control: 'input', label: '环境采样远面', default: 10, min: 0.001, step: 1 },
            { key: 'sky.animationSpeed', type: 'number', label: '晴空流云速度', min: 0, max: 5 },
            { key: 'sky.interval', type: 'number', label: '晴空缓存更新间隔', min: 0.1, max: 5 },
            { key: 'sky.zenithColor', type: 'color', label: '天顶颜色' },
            { key: 'sky.horizonColor', type: 'color', label: '地平线颜色' },
            {
                key: 'followCamera',
                label: '跟随相机',
                type: 'boolean',
                default: false,
                description: '开启后云层水平位置随相机移动，适合大场景天空效果'
            },
            {
                key: 'followCameraY',
                label: '跟随相机高度',
                type: 'boolean',
                default: false,
                description: '默认关闭，避免云层底边被带到相机高度'
            },
            {
                key: 'height',
                label: '云层高度(Y)',
                type: 'number',
                default: 120,
                min: -10000,
                max: 10000,
                step: 1,
                description: '云层底部所在的场景 Y 高度'
            },
            {
                key: 'position',
                label: '位置偏移',
                type: 'vector3',
                default: [0, 0, 0],
                description: 'X/Z 控制水平偏移，Y 会叠加到云层高度'
            },
            {
                key: 'rotation',
                label: '角度校正',
                type: 'vector3',
                default: [0, 0, 0],
                description: '用于微调云层平面与场景地面的夹角'
            },
            {
                key: 'radius',
                label: '云层半径',
                type: 'number',
                default: 480,
                min: 50,
                max: 5000,
                step: 10
            },
            {
                key: 'thickness',
                label: '云层厚度',
                type: 'number',
                default: 60,
                min: 0,
                max: 1000,
                step: 5
            },
            {
                key: 'layerCount',
                label: '体积切片层数',
                type: 'number',
                default: 8,
                min: 1,
                max: 8,
                step: 1
            },
            {
                key: 'segments',
                label: '云层细分',
                type: 'number',
                default: 96,
                min: 16,
                max: 192,
                step: 8
            },
            {
                key: 'coverage',
                label: '云量覆盖',
                type: 'number',
                default: 0.58,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'opacity',
                label: '云层透明度',
                type: 'number',
                default: 0.72,
                min: 0,
                max: 1,
                step: 0.01
            },
            {
                key: 'density',
                label: '云体密度',
                type: 'number',
                default: 1,
                min: 0,
                max: 3,
                step: 0.05
            },
            {
                key: 'softness',
                label: '边缘柔和',
                type: 'number',
                default: 0.22,
                min: 0.01,
                max: 0.8,
                step: 0.01
            },
            {
                key: 'noiseScale',
                label: '云团尺度',
                type: 'number',
                default: 155,
                min: 20,
                max: 800,
                step: 5
            },
            {
                key: 'horizonFade',
                label: '地平线淡出',
                type: 'number',
                default: 0.2,
                min: 0.03,
                max: 0.95,
                step: 0.01
            },
            {
                key: 'evolutionSpeed',
                label: '形态演化速度',
                type: 'number',
                default: 0.04,
                min: 0,
                max: 1,
                step: 0.005
            },
            {
                key: 'shapeContrast',
                label: '云体起伏',
                type: 'number',
                default: 1.05,
                min: 0.2,
                max: 3,
                step: 0.05
            },
            {
                key: 'lightIntensity',
                label: '体积受光强度',
                type: 'number',
                default: 1,
                min: 0,
                max: 3,
                step: 0.05
            },
            {
                key: 'postProcessing.steps',
                label: '体积云采样步数',
                type: 'number',
                default: 18,
                min: 4,
                max: 32,
                step: 1
            },
            {
                key: 'postProcessing.maxDistance',
                label: '体积云最远距离',
                type: 'number',
                default: 3000,
                min: 1,
                max: 1000000,
                step: 50
            },
            {
                key: 'cloudColor',
                label: '云层亮部',
                type: 'color',
                default: '#f2f6fb'
            },
            {
                key: 'shadowColor',
                label: '云层暗部',
                type: 'color',
                default: '#8795aa'
            },
            {
                key: 'sunColor',
                label: '太阳高光',
                type: 'color',
                default: '#fff2ce'
            },
            {
                key: 'sunDirection',
                label: '太阳方向',
                type: 'vector3',
                default: [0.35, 0.76, 0.25]
            },
            {
                key: 'wind.direction',
                label: '风向',
                type: 'vector2',
                default: [1, 0.2],
                labels: ['X', 'Z'],
                step: 0.01
            },
            {
                key: 'wind.speed',
                label: '风速',
                type: 'number',
                default: 0.052,
                min: 0,
                max: 1,
                step: 0.001
            }
        ]
    };
}
