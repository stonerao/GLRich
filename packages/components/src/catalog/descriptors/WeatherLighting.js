import { createVisualConfig, visualMethods, visualEvents, visualPresetOptions } from '../defaults/WeatherLightingVisual.js';

export function createMetadata() {
    return {
        displayName: '气象与光照',
        description: '在线天气（≤30min）+ 手动天气切换 + 太阳位置光照 + 夜间路灯联动',
        icon: '🌦️',
        category: 'effects',
        eventDefinitions: visualEvents,
        defaultConfig: {
            name: 'weather-lighting',
            visualPreset: 'weather',
            visual: createVisualConfig(),
            mode: 'manual',
            location: {
                lat: 29.0001,
                lon: 130.0001
            },
            provider: {
                url: '/w3d-api/weather/current',
                updateIntervalMinutes: 30,
                timeoutMs: 8000
            },
            weather: {
                preset: 'clear',
                enabled: true
            },
            clouds: {
                enabled: true,
                autoByWeather: true,
                renderMode: 'mesh',
                radius: 480,
                thickness: 60,
                height: 120,
                layerCount: 8,
                evolutionSpeed: 0.04,
                shapeContrast: 1.05,
                lightIntensity: 1.0,
                followCamera: false,
                followCameraY: false,
                postProcessing: {
                    enabled: false,
                    maxDistance: 3000,
                    steps: 18
                }
            },
            lighting: {
                timeHour: new Date().getHours(),
                castShadow: true,
                shadowMapSize: 2048,
                autoApplyMeshShadows: true,
                shadowGround: {
                    enabled: true,
                    y: 0,
                    opacity: 0.25
                }
            },
            area: {
                enabled: true,
                followCamera: false,
                center: [0, 0, 0],
                size: [120, 60, 120]
            },
            roadsideLights: {
                enabled: true,
                streetLightType: 'streetLight',
                signalLightType: 'signalLight',
                streetLightIntensity: 2.0,
                signalLightIntensity: 1.2,
                distance: 35,
                decay: 2
            }
        },
        methods: [
            ...visualMethods,
            { name: 'setMode', title: '设置模式', description: '设置 manual/auto 模式' },
            { name: 'setWeatherPreset', title: '设置天气', description: '设置天气预设类型' },
            { name: 'setTimePreset', title: '设置时间预设', description: '设置 dawn/day/dusk/night 预设' },
            { name: 'setTimeHour', title: '设置小时', description: '设置手动时间小时数' },
            { name: 'refreshNow', title: '立即刷新', description: '立即刷新天气与光照状态' },
            { name: 'getShadowDebugInfo', title: '获取阴影信息', description: '获取阴影调试信息' },
            {
                name: 'computeShadowFit',
                title: '计算阴影包围',
                description: '计算并返回阴影相机包围建议',
                params: [
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        configSchema: [
            { key: 'visualPreset', label: '视觉模式', type: 'select', default: 'weather', options: visualPresetOptions },
            { key: 'visual', label: '场景视觉联动', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true },
            {
                key: 'mode',
                label: '模式',
                type: 'select',
                default: 'manual',
                options: [
                    { label: '手动', value: 'manual' },
                    { label: '自动（在线天气）', value: 'auto' }
                ]
            },
            {
                key: 'location.lat',
                label: '纬度 (lat)',
                type: 'text',
                default: '29.0001',
                placeholder: '29.0001'
            },
            {
                key: 'location.lon',
                label: '经度 (lon)',
                type: 'text',
                default: '130.0001',
                placeholder: '130.0001'
            },
            {
                key: 'provider.url',
                label: '天气 API URL',
                type: 'text',
                default: '/w3d-api/weather/current',
                placeholder: '/w3d-api/weather/current'
            },
            {
                key: 'provider.updateIntervalMinutes',
                label: '天气更新间隔(分钟)',
                type: 'number',
                default: 30,
                min: 1,
                max: 60,
                step: 1
            },
            {
                key: 'weather.enabled',
                label: '启用天气粒子效果',
                type: 'boolean',
                default: true
            },
            {
                key: 'weather.preset',
                label: '天气（手动）',
                type: 'select',
                default: 'clear',
                options: [
                    { label: '晴天', value: 'clear' },
                    { label: '小雨', value: 'rainLight' },
                    { label: '大雨', value: 'rainHeavy' },
                    { label: '雪', value: 'snow' },
                    { label: '雾（占位）', value: 'fog' },
                    { label: '多云（云层）', value: 'cloudy' }
                ]
            },
            {
                key: 'clouds.enabled',
                label: '启用云层联动',
                type: 'boolean',
                default: true
            },
            {
                key: 'clouds.autoByWeather',
                label: '按天气自动切换云层',
                type: 'boolean',
                default: true
            },
            {
                key: 'clouds.renderMode',
                label: '云层渲染模式',
                type: 'select',
                default: 'mesh',
                options: [
                    { label: '网格云层', value: 'mesh' },
                    { label: '后期体积云', value: 'postprocess' }
                ]
            },
            {
                key: 'clouds.postProcessing.enabled',
                label: '联动后期体积云',
                type: 'boolean',
                default: false
            },
            {
                key: 'clouds.followCamera',
                label: '云层跟随相机',
                type: 'boolean',
                default: false
            },
            {
                key: 'clouds.followCameraY',
                label: '云层跟随相机高度',
                type: 'boolean',
                default: false
            },
            {
                key: 'clouds.height',
                label: '云层高度(Y)',
                type: 'number',
                default: 120,
                min: -10000,
                max: 10000,
                step: 1
            },
            {
                key: 'clouds.radius',
                label: '云层半径',
                type: 'number',
                default: 480,
                min: 50,
                max: 5000,
                step: 10
            },
            {
                key: 'clouds.thickness',
                label: '云层厚度',
                type: 'number',
                default: 60,
                min: 0,
                max: 1000,
                step: 5
            },
            {
                key: 'clouds.layerCount',
                label: '云层体积切片',
                type: 'number',
                default: 8,
                min: 1,
                max: 8,
                step: 1
            },
            {
                key: 'clouds.evolutionSpeed',
                label: '云层形态演化',
                type: 'number',
                default: 0.04,
                min: 0,
                max: 1,
                step: 0.005
            },
            {
                key: 'clouds.shapeContrast',
                label: '云体起伏',
                type: 'number',
                default: 1.05,
                min: 0.2,
                max: 3,
                step: 0.05
            },
            {
                key: 'clouds.lightIntensity',
                label: '云体受光强度',
                type: 'number',
                default: 1,
                min: 0,
                max: 3,
                step: 0.05
            },
            {
                key: 'clouds.postProcessing.steps',
                label: '云层采样步数',
                type: 'number',
                default: 18,
                min: 4,
                max: 32,
                step: 1
            },
            {
                key: 'clouds.postProcessing.maxDistance',
                label: '云层最远距离',
                type: 'number',
                default: 3000,
                min: 1,
                max: 1000000,
                step: 50
            },
            {
                key: 'lighting.timeHour',
                label: '当前时段(小时)',
                type: 'number',
                default: new Date().getHours(),
                min: 0,
                max: 23,
                step: 1,
                description: '0-23。夜间(20-5)自动关闭太阳光与阴影'
            },
            {
                key: 'lighting.castShadow',
                label: '太阳投射阴影',
                type: 'boolean',
                default: true
            },
            {
                key: 'lighting.shadowMapSize',
                label: '阴影贴图尺寸',
                type: 'number',
                default: 2048,
                min: 256,
                max: 8192,
                step: 256
            },
            {
                key: 'lighting.shadowGround.enabled',
                label: '接收阴影地面',
                type: 'boolean',
                default: true
            },
            {
                key: 'lighting.shadowGround.y',
                label: '地面高度(Y)',
                type: 'number',
                default: 0,
                min: -1000,
                max: 1000,
                step: 0.1
            },
            {
                key: 'lighting.shadowGround.opacity',
                label: '阴影深浅(不透明度)',
                type: 'number',
                default: 0.25,
                min: 0,
                max: 1,
                step: 0.05
            },
            {
                key: 'area.followCamera',
                label: '天气区域跟随相机',
                type: 'boolean',
                default: true
            },
            {
                key: 'area.center',
                label: '天气区域中心',
                type: 'vector3',
                default: [0, 0, 0]
            },
            {
                key: 'area.size',
                label: '天气区域尺寸',
                type: 'vector3',
                default: [120, 60, 120]
            },
            {
                key: 'roadsideLights.enabled',
                label: '夜间路灯/信号灯补光',
                type: 'boolean',
                default: true
            },
            {
                key: 'roadsideLights.streetLightIntensity',
                label: '路灯强度',
                type: 'number',
                default: 2.0,
                min: 0,
                max: 10,
                step: 0.1
            },
            {
                key: 'roadsideLights.signalLightIntensity',
                label: '信号灯强度',
                type: 'number',
                default: 1.2,
                min: 0,
                max: 10,
                step: 0.1
            }
        ]
    };
}
