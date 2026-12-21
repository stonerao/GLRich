export const visualPresetOptions = [
    { label: '常规气象光照', value: 'weather' },
    { label: '铝厂原始效果', value: 'original' },
    { label: '铝厂结构效果', value: 'structure' },
    { label: '铝厂晴天效果', value: 'daylight' }
];

export const visualMethods = [
    { name: 'setVisualPreset', title: '切换场景视觉模式', params: [{ name: 'preset', type: 'string', required: true }] },
    { name: 'getVisualState', title: '读取视觉模式与资源状态' },
    { name: 'setVisualClock', title: '设置装饰时间', params: [{ name: 'clock', type: 'object', required: true }] },
    { name: 'refreshVisualBindings', title: '重新绑定视觉组件' }
];

export const visualEvents = [
    { name: 'visualReady', title: '视觉模式就绪' },
    { name: 'visualStateChanged', title: '视觉资源状态变化' },
    { name: 'visualPresetChanged', title: '视觉模式变化' },
    { name: 'visualError', title: '视觉配置或资源错误' }
];

export function createVisualConfig() {
    return {
        cloudsRef: '', postProcessingRef: '', modelRefs: [], waterRefs: [],
        sunPosition: [500, 400, -250], environmentIntensity: 0.55,
        fog: { color: '#a6c8e2', near: 1500, far: 7500 },
        lightLayers: [0, 1, 2, 3, 4], isolateSceneLights: true,
        clock: { paused: false, timeSeconds: null }
    };
}

export function validateVisualConfig(config) {
    if (!visualPresetOptions.some(option => option.value === config.visualPreset)) throw new Error('未知视觉模式');
    const value = config.visual;
    if (!value || !Array.isArray(value.modelRefs) || !value.modelRefs.every(ref => typeof ref === 'string' && ref)) throw new Error('模型组件引用必须为非空字符串数组');
    if (!Array.isArray(value.waterRefs) || !value.waterRefs.every(ref => typeof ref === 'string' && ref)) throw new Error('水面组件引用必须为非空字符串数组');
    if (typeof value.cloudsRef !== 'string' || typeof value.postProcessingRef !== 'string') throw new Error('天空与后期组件引用必须为字符串');
    if (!Array.isArray(value.sunPosition) || value.sunPosition.length !== 3 || !value.sunPosition.every(Number.isFinite) || !value.sunPosition.some(number => number !== 0)) throw new Error('太阳位置必须为三个有限数值且不能位于原点');
    if (!Number.isFinite(value.environmentIntensity) || value.environmentIntensity < 0) throw new Error('环境强度必须为非负有限数值');
    if (!Number.isFinite(value.fog?.near) || !Number.isFinite(value.fog?.far) || value.fog.near < 0 || value.fog.far <= value.fog.near) throw new Error('雾远端必须大于近端');
    if (!Array.isArray(value.lightLayers) || !value.lightLayers.every(layer => Number.isInteger(layer) && layer >= 0 && layer <= 31)) throw new Error('灯光层必须为 0—31 的整数数组');
    if (typeof value.clock?.paused !== 'boolean' || (value.clock.timeSeconds !== null && (!Number.isFinite(value.clock.timeSeconds) || value.clock.timeSeconds < 0))) throw new Error('装饰时钟需要暂停状态和非负秒数或 null');
    return config;
}
