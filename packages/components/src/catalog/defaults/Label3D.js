export const labelTemplateOptions = [
    { label: '普通文字', value: 'text' }, { label: '运行对象卡片', value: 'operations' },
    { label: '生产节点名称', value: 'productionName' }, { label: '生产步骤卡片', value: 'productionStep' },
    { label: '工序业务卡片', value: 'business' }, { label: '巡视检查点', value: 'checkpoint' }
];

export function createLabelPresentationConfig() {
    return {
        layout: { mode: 'none', category: 'all', gap: 12, maxOffset: 200, bounds: null, spatialDistanceScale: true },
        aggregation: { enabled: false, key: 'area', maxExpanded: 6 },
        selectedId: '', expandedArea: '', contextKey: ''
    };
}

export const labelStyleDefaults = {
    sizeMode: 'world', pixelWidth: null, pixelHeight: null, template: 'text', priority: 0,
    redrawOnFontsReady: true, leader: false, leaderStartOffset: 3, anchorOffset: 0
};

export const labelTemplatePresets = {
    operations: { template: 'operations', sizeMode: 'screen', depthTest: true, depthWrite: false, toneMapped: false, leader: true },
    productionName: { template: 'productionName', sizeMode: 'screen', depthTest: false, depthWrite: false, toneMapped: false },
    productionStep: { template: 'productionStep', sizeMode: 'screen', depthTest: false, depthWrite: false, toneMapped: false },
    business: { template: 'business', sizeMode: 'world', depthTest: true, depthWrite: false, toneMapped: false, leader: true },
    checkpoint: { template: 'checkpoint', sizeMode: 'world', depthTest: true, depthWrite: false, toneMapped: false }
};

export const labelPresentationMethods = [
    { name: 'selectLabel', title: '选择标签并优先展开所在区域', params: [{ name: 'id', type: 'string', required: true }] },
    { name: 'expandArea', title: '展开标签区域', params: [{ name: 'area', type: 'string', required: true }] },
    { name: 'resetLayout', title: '复位标签选择和聚合展开' },
    { name: 'setLayoutBounds', title: '设置标签可用的 CSS 像素矩形', params: [{ name: 'bounds', type: 'object', required: true }] },
    { name: 'getLayoutState', title: '读取标签布局与字体状态' },
    { name: 'redrawLabels', title: '重新绘制标签纹理' }
];

export const labelPresentationEvents = [
    { name: 'layoutChanged', title: '标签布局变化' }, { name: 'areaExpanded', title: '区域标签展开' },
    { name: 'selectionChanged', title: '标签选择变化' }, { name: 'fontsReady', title: '标签字体就绪' },
    { name: 'labelError', title: '标签绘制或字体错误' }
];

export function validateLabelPresentation(config) {
    const { layout, aggregation, globalConfig = {} } = config;
    if (!['none', 'avoid', 'operations'].includes(layout.mode)) throw new Error('未知标签布局模式');
    if (![layout.gap, layout.maxOffset].every(value => Number.isFinite(value) && value >= 0)) throw new Error('标签间距和最大位移必须为非负数');
    if (layout.bounds && (!['left', 'right', 'top', 'bottom'].every(key => Number.isFinite(layout.bounds[key])) || layout.bounds.right <= layout.bounds.left || layout.bounds.bottom <= layout.bounds.top)) throw new Error('标签布局矩形无效');
    if (typeof aggregation.key !== 'string' || !aggregation.key || !Number.isInteger(aggregation.maxExpanded) || aggregation.maxExpanded < 1 || aggregation.maxExpanded > 6) throw new Error('聚合需要区域字段，展开数量为 1—6');
    for (const style of [globalConfig, ...(config.labels || []).map(label => ({ ...globalConfig, ...label.config }))]) {
        if (style.sizeMode && !['world', 'screen'].includes(style.sizeMode)) throw new Error('未知标签尺寸模式');
        if (style.template && !labelTemplateOptions.some(option => option.value === style.template)) throw new Error('未知标签模板');
        if (style.sizeMode === 'screen' && style.renderMode === 'plane' && style.billboard === false) throw new Error('屏幕尺寸 Plane 标签需要面向相机');
        for (const key of ['pixelWidth', 'pixelHeight']) if (style[key] != null && (!Number.isFinite(style[key]) || style[key] <= 0)) throw new Error('标签像素尺寸必须为正数');
        for (const key of ['priority', 'anchorOffset', 'leaderStartOffset']) if (style[key] !== undefined && !Number.isFinite(style[key])) throw new Error('标签优先级和高度偏移必须为有限数值');
    }
    for (const row of config.labels || []) {
        const template = row.config?.template || globalConfig.template;
        if (template === 'operations') {
            const item = row.content?.entity;
            if (!item || !['person', 'vehicle', 'device', 'cluster', 'drone', 'robot'].includes(item.type)) throw new Error(`运行标签需要 content.entity.type: ${row.id}`);
            if (item.type === 'device' && !Array.isArray(item.metrics)) throw new Error(`设备标签需要 metrics 数组: ${row.id}`);
            if (['vehicle', 'drone', 'robot'].includes(item.type) && !item.route) throw new Error(`运行标签需要 route: ${row.id}`);
            if (['drone', 'robot'].includes(item.type) && !item.inspectionTarget) throw new Error(`巡视标签需要 inspectionTarget: ${row.id}`);
        }
        if (template === 'productionStep' && (!row.content?.step || !Array.isArray(row.content.step.metrics))) throw new Error(`生产步骤标签需要 content.step 和 metrics: ${row.id}`);
    }
    return config;
}
