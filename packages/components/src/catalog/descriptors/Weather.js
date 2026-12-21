export function resolveWeatherOptions(options = {}) {
    const type = options.type || 'rain';
    return {
        type,
        count: options.count || 10000,
        speed: options.speed || 1.0,
        size: options.size || (type === 'rain' ? 0.1 : 0.5),
        color: options.color || 0xffffff,
        area: options.area || 100,
        height: options.height || 50
    };
}

export function createMetadata() {
    return {
        displayName: '基础雨雪粒子',
        description: '使用 PointsMaterial 表现下落粒子，雪模式增加水平漂移；不是雨线着色器。构造时雪模式默认 size 为 0.5，雨模式为 0.1；setType 保留已有尺寸等参数并重建粒子。',
        icon: '🌧️', category: 'effects', defaultConfig: resolveWeatherOptions(),
        configSchema: [
            { key: 'type', type: 'select', label: '模式', options: [{ label: '雨', value: 'rain' }, { label: '雪', value: 'snow' }] },
            { key: 'count', type: 'number', label: '粒子数量', description: '构造时 0 回退为 10000，不能用于关闭效果' },
            { key: 'speed', type: 'number', label: '速度系数', description: '构造时 0 回退为 1' },
            { key: 'size', type: 'number', label: '粒子尺寸' },
            { key: 'color', type: 'color', label: '颜色', description: 'Three 颜色值，例如 0xffffff 或 #ffffff；数值 0 使用默认白色' },
            { key: 'area', type: 'number', label: '水平范围' },
            { key: 'height', type: 'number', label: '垂直范围' }
        ],
        methods: [{ name: 'setType', title: '切换雨雪模式', params: [{ name: 'type', type: 'string', required: true, description: 'rain 或 snow' }] }],
        eventDefinitions: []
    };
}
