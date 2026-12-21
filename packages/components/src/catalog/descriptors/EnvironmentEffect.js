export const createDefaultConfig = () => ({
    particleCount: 1000,                    // 粒子数量
    particleSize: 0.5,                      // 粒子大小
    particleTexture: '', // 粒子纹理路径
    effectArea: { width: 50, height: 30, depth: 50, center: [0, 0, 0], followCamera: false }, // 效果区域范围
    animationSpeed: 1.0,                    // 动画速度倍率
    opacity: 0.6,                           // 粒子透明度
    color: 0xffffff,                        // 粒子颜色
    windDirection: { x: 1, y: 0, z: 0 }     // 风向（用于风速效果）
});

export const createEffectConfigs = () => ({
    temperature: {
        name: '温度效果',
        colorStart: 0xFF6600,
        colorEnd: 0xFFAA00,
        opacityMin: 0.3,
        opacityMax: 0.6,
        sizeMin: 0.3,
        sizeMax: 0.8,
        movement: 'rise',       // 向上飘动
        speed: 0.5
    },
    humidity: {
        name: '湿度效果',
        colorStart: 0xFFFFFF,
        colorEnd: 0xCCEEFF,
        opacityMin: 0.2,
        opacityMax: 0.5,
        sizeMin: 0.8,
        sizeMax: 1.5,
        movement: 'float',      // 漂浮
        speed: 0.2
    },
    wind: {
        name: '风速效果',
        colorStart: 0xCCCCCC,
        colorEnd: 0xEEEEEE,
        opacityMin: 0.4,
        opacityMax: 0.7,
        sizeMin: 0.4,
        sizeMax: 1.0,
        movement: 'horizontal', // 水平移动
        speed: 2.0
    },
    rain: {
        name: '雨量效果',
        colorStart: 0xAADDFF,
        colorEnd: 0x88CCFF,
        opacityMin: 0.6,
        opacityMax: 0.9,
        sizeMin: 0.1,
        sizeMax: 0.3,
        scaleY: 3.0,            // 雨滴拉伸
        movement: 'fall',       // 向下掉落
        speed: 3.0,
        texture: '' // 雨滴图标
    },
    snow: {
        name: '下雪效果',
        colorStart: 0xFFFFFF,
        colorEnd: 0xEEEEFF,
        opacityMin: 0.7,
        opacityMax: 1.0,
        sizeMin: 0.3,
        sizeMax: 0.8,
        movement: 'snowfall',   // 雪花飘落
        speed: 0.8,
        texture: '' // 雪花图标
    },
    pollution: {
        name: '污染效果',
        colorStart: 0x8B7355,   // 棕褐色（烟雾）
        colorEnd: 0x556B2F,     // 暗橄榄绿（有毒气体）
        opacityMin: 0.4,
        opacityMax: 0.7,
        sizeMin: 1.5,
        sizeMax: 3.0,           // 较大粒子模拟浓雾
        movement: 'pollution',  // 污染雾气漂浮
        speed: 0.15
    },
    noise: {
        name: '噪音效果',
        colorStart: 0xFF6600,   // 橙色（警示色）
        colorEnd: 0xFFCC00,     // 黄色
        opacityMin: 0.3,
        opacityMax: 0.8,
        sizeMin: 0.2,
        sizeMax: 0.6,
        movement: 'pulse',      // 脉冲波动
        speed: 2.5
    }
});

export function createMetadata() {
    return {
        displayName: '环境粒子可视化',
        description: '温度、湿度、风、雨、雪、污染、噪音的粒子表达，不是物理模拟，不修改场景背景或全局灯光。粒子使用 PointsMaterial 的统一尺寸和透明度，未接入逐粒子尺寸/透明度着色器。雨雪预设及默认纹理 URL 需宿主提供，SDK 不附带这些图片。',
        icon: '🌦️', category: 'effects', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'setEffect', params: [
                { name: 'effectType', type: 'string', required: true, description: Object.keys(createEffectConfigs()).join('/') + '/none' },
                { name: 'intensity', type: 'number', default: 50, description: '0—100，可视化强度' }
            ] },
            { name: 'clearEffect', params: [] },
            { name: 'updateIntensity', params: [{ name: 'intensity', type: 'number', required: true }] },
            { name: 'getEffectInfo', params: [] },
            { name: 'setEffectArea', params: [
                { name: 'width', type: 'number', required: true },
                { name: 'height', type: 'number', required: true },
                { name: 'depth', type: 'number', required: true }
            ] },
            { name: 'setWindDirection', params: [
                { name: 'x', type: 'number', required: true },
                { name: 'y', type: 'number', required: true },
                { name: 'z', type: 'number', required: true }
            ] }
        ],
        eventDefinitions: [{ name: 'effectChanged' }, { name: 'effectCleared' }, { name: 'intensityChanged' }]
    };
}

