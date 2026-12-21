import { defaultConfig, methodDefinitions, eventDefinitions } from '../defaults/InspectionPatrol.js';

export function createMetadata() {
    return {
    displayName: '智能巡检',
    description: '无人机或机器人巡视；共享工业会话支持真实状态、历史轨迹、源程序模型和同渲染器机载取景，兼容独立实时路线模式',
    icon: '🤖',
    category: 'inspection',
    defaultConfig: defaultConfig,
    methods: methodDefinitions,
    eventDefinitions: eventDefinitions,
    configSchema: [
        { key: 'industrial.enabled', label: '共享工业巡视模式', type: 'boolean', default: false, description: '使用项目业务会话的状态、绝对时间和命令权限；不自动启动第二套模拟' },
        { key: 'industrial.types', label: '巡视对象类型', type: 'json', description: '允许 drone、robot，保持业务配置中的原始 ID' },
        { key: 'industrial.entityIds', label: '配置对象范围', type: 'json', description: '持久化来源范围，空数组为全部。临时显隐使用 setVisibleEntities/setEntityVisible，不写工程；运行态空数组隐藏全部，null 恢复筛选。' },
        { key: 'industrial.category', label: '运行显示类别', type: 'select', default: 'all', options: [{ label: '综合态势', value: 'all' }, { label: '智能巡视', value: 'inspection' }, { label: '无人机', value: 'drone' }, { label: '机器人', value: 'robot' }, { label: '车辆运输', value: 'vehicle' }, { label: '人员定位', value: 'person' }, { label: '设备状态', value: 'device' }] },
        { key: 'industrial.modelSource', label: '工业对象模型来源', type: 'select', default: 'procedural', options: [{ label: '受信程序模型', value: 'procedural' }, { label: '上传的 URL 模型', value: 'url' }] },
        { key: 'industrial.modelPreset', label: '程序模型预设', type: 'select', default: 'alumina', options: [{ label: '铝厂源无人机与机器人', value: 'alumina' }] },
        { key: 'industrial.labels', label: '显示巡视状态卡', type: 'boolean', default: true },
        { key: 'industrial.labelBounds', label: '状态卡布局边界', type: 'json', description: '相对于三维画布的 CSS 像素边界，null 使用整个画布' },
        { key: 'industrial.factoryRef', label: '遮挡厂区模型引用', type: 'string', default: '' },
        { key: 'industrial.viewRef', label: '机载画面引用', type: 'string', default: '', description: '为空时由巡视组件 ID 生成稳定引用，供二维场景视窗选择' },
        { key: 'industrial.sensorNodes', label: '模型云台节点', type: 'json', description: 'URL 模型需提供实际云台节点名；缺节点不会伪造镜头' },
        { key: 'industrial.tracks.history', label: '显示历史轨迹', type: 'boolean', default: false },
        { key: 'industrial.tracks.future', label: '显示计划轨迹', type: 'boolean', default: false },
        { key: 'industrial.tracks.all', label: '显示所有巡视对象轨迹', type: 'boolean', default: false },
        { key: 'industrial.tracks.range', label: '历史范围', type: 'select', default: 'recent', options: [{ label: '最近 120 秒', value: 'recent' }, { label: '当前任务', value: 'mission' }] },
        { key: 'industrial.picking.occlusion', label: '按厂区模型遮挡拾取', type: 'boolean', default: true },
        { key: 'industrial.dynamicLayer', label: '动态模型层', type: 'number', default: 3, min: 0, max: 31, step: 1 },
        { key: 'industrial.businessLayer', label: '状态卡与轨迹层', type: 'number', default: 2, min: 0, max: 31, step: 1 },
        { key: 'assetType', label: '独立实时模式模型来源', type: 'select', default: 'model', options: [{ label: 'URL 模型', value: 'model' }, { label: '图片', value: 'image' }, { label: '源程序模型', value: 'procedural' }] },
        {
            key: 'entityType',
            label: '巡检设备',
            type: 'select',
            default: 'robot',
            options: [
                { label: '机器人', value: 'robot' },
                { label: '无人机', value: 'drone' }
            ]
        },
        { key: 'modelUrl', label: '设备模型', type: 'asset', category: 'model', description: '选择无人机或机器人 GLB/GLTF 模型' },
        { key: 'fitSize', label: '模型适配尺寸', type: 'number', default: 1, min: 0.01, max: 1000, step: 0.01 },
        { key: 'modelScale', label: '模型额外缩放', type: 'number', default: 1, min: 0.01, max: 1000, step: 0.01 },
        { key: 'points', label: '巡检路线', type: 'json', editor: 'manager', hiddenInBasicPanel: true, advancedRaw: true, description: '可在轨迹编辑面板中拾取工厂模型表面点位' },
        { key: 'speed', label: '巡检速度', type: 'number', default: 1.5, min: 0.1, max: 100, step: 0.1 },
        { key: 'loop', label: '循环巡检', type: 'boolean', default: true },
        { key: 'autoStart', label: '自动开始', type: 'boolean', default: true },
        { key: 'inspection.enabled', label: '启用关键点检测', type: 'boolean', default: true },
        { key: 'inspection.autoFromRoutePoints', label: '路线点自动作为检测点', type: 'boolean', default: true },
        { key: 'inspection.dwellMs', label: '默认检测停留(ms)', type: 'number', default: 3000, min: 0, max: 600000, step: 500 },
        { key: 'inspection.autoResume', label: '检测后自动继续', type: 'boolean', default: true },
        { key: 'inspection.showMarkers', label: '显示检测点', type: 'boolean', default: true },
        { key: 'inspectionPoints', label: '自定义检测点', type: 'json', description: '可配置 pathIndex/progress、dwellMs、detectionType 和 mockResult' },
        { key: 'video.enabled', label: '显示实时视频', type: 'boolean', default: true },
        { key: 'video.url', label: '视频资源', type: 'asset', category: 'video', default: '' },
        {
            key: 'video.format',
            label: '视频格式',
            type: 'select',
            default: 'mp4',
            options: [
                { label: 'MP4', value: 'mp4' },
                { label: 'HLS (m3u8)', value: 'hls' },
                { label: 'FLV', value: 'flv' }
            ]
        },
        { key: 'video.openOnStart', label: '启动时打开视频', type: 'boolean', default: true },
        { key: 'video.autoplay', label: '自动播放视频', type: 'boolean', default: true },
        { key: 'video.loop', label: '循环播放测试视频', type: 'boolean', default: true },
        {
            key: 'video.position',
            label: '视频位置',
            type: 'select',
            default: 'bottom-right',
            options: [
                { label: '右下', value: 'bottom-right' },
                { label: '左下', value: 'bottom-left' },
                { label: '右上', value: 'top-right' },
                { label: '左上', value: 'top-left' },
                { label: '固定坐标', value: 'fixed' }
            ]
        },
        { key: 'video.offsetX', label: '视频水平边距', type: 'number', default: 24, min: 0, max: 2000, step: 4 },
        { key: 'video.offsetY', label: '视频垂直边距', type: 'number', default: 24, min: 0, max: 2000, step: 4 },
        { key: 'video.left', label: '固定位置 X', type: 'number', default: 120, min: 0, max: 4000, step: 4 },
        { key: 'video.top', label: '固定位置 Y', type: 'number', default: 120, min: 0, max: 4000, step: 4 },
        { key: 'video.width', label: '视频宽度', type: 'number', default: 420, min: 320, max: 1600, step: 20 },
        { key: 'video.height', label: '视频高度', type: 'number', default: 236, min: 180, max: 900, step: 10 },
        { key: 'video.muted', label: '视频静音', type: 'boolean', default: true },
        { key: 'video.controls', label: '显示播放控件', type: 'boolean', default: true },
        { key: 'modelAnimation.enabled', label: '播放模型动画', type: 'boolean', default: true },
        { key: 'modelAnimation.clipIndex', label: '模型动画索引', type: 'number', default: 0, min: 0, max: 100, step: 1 },
        { key: 'modelAnimation.timeScale', label: '模型动画速度', type: 'number', default: 1, min: 0.1, max: 5, step: 0.1 }
    ]
};
}
