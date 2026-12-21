export const createDefaultConfig = () => ({
    url: '',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1,
    // DXF 特定配置
    fonts: null, // 字体文件 URL 数组，用于文本渲染
    clearColor: '#000000', // 背景颜色
    clearAlpha: 0, // 背景透明度
    autoResize: false, // 是否自动调整大小
    colorCorrection: true, // 是否进行颜色校正
    // 显示选项
    showLayers: true,
    visibleLayers: null, // null 表示显示所有图层，或者传入图层名称数组
    // 交互选项
    enableInteraction: true,
    // 查看器选项
    canvasAlpha: true,
    canvasPremultipliedAlpha: false,
    antialias: true,
    preserveDrawingBuffer: false
});

export function createMetadata() {
    return {
        displayName: '基础 DXF 图纸加载器',
        description: '基于 dxf-parser 绘制 LINE、LWPOLYLINE、POLYLINE、CIRCLE、ARC、SPLINE，其他实体忽略；样条使用 CatmullRom 近似，颜色表仅作简化处理。fonts/clearColor 等旧 viewer 参数未用于当前渲染。加载末尾会居中，覆盖初始 position，可再调用 applyTransform。',
        icon: '📏', category: 'loaders', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'getLayers', params: [] },
            { name: 'getLayersInfo', params: [] },
            { name: 'setVisibleLayers', description: '设置对象可见图层集合，不同步图层信息表的 visible 字段', params: [{ name: 'layerNames', type: 'array', required: true }] },
            { name: 'setLayerVisible', params: [{ name: 'layerName', type: 'string', required: true }, { name: 'visible', type: 'boolean', required: true }] },
            { name: 'applyTransform', params: [] },
            { name: 'getInteractiveObjects', params: [] }
        ],
        eventDefinitions: [
            { name: 'loadStart' }, { name: 'loadProgress', description: '分阶段进度，不是网络字节百分比' },
            { name: 'loadComplete' }, { name: 'error' }
        ]
    };
}

