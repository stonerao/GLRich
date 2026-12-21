import { entityVisibilityMethods } from './visibility.js';

export function createIndustrialTrackingConfig() {
    return {
        enabled: false, timeDomain: 'operations', types: ['vehicle', 'person', 'device'], entityIds: [], category: 'all',
        factoryModelRef: '', renderLayer: 3, labelLayer: 2,
        models: {
            vehicle: { modelRef: '', url: '', node: '', levels: [{ node: 'ladle-truck-near', distance: 0 }, { node: 'ladle-truck-medium', distance: 85 }, { node: 'ladle-truck-far', distance: 220 }], hysteresis: 0.12, scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] },
            person: { modelRef: '', url: '', node: '', levels: [{ node: 'power-worker-near', distance: 0 }, { node: 'power-worker-medium', distance: 20 }, { node: 'power-worker-far', distance: 65 }], hysteresis: 0.12, scale: 1, rotation: [0, 0, 0], offset: [0, 0, 0] }
        },
        labels: { enabled: true, bounds: null },
        aggregation: { enabled: true, distance: 550 },
        selection: { deviceFence: true, route: true, history: true, restrictedZones: true },
        picking: { dragThreshold: 5, occlusion: true, epsilon: 0.5, occluderLayers: [0, 1] }
    };
}

export function validateIndustrialTracking(config) {
    if (!config.enabled) return;
    if (config.timeDomain !== 'operations') throw new Error('实体运行只使用 operations 时间域');
    if (!Array.isArray(config.types) || !config.types.every(type => typeof type === 'string' && type)) throw new Error('实体类型必须为非空字符串数组');
    if (!Array.isArray(config.entityIds) || !config.entityIds.every(id => typeof id === 'string' && id)) throw new Error('实体筛选必须为已有 ID 字符串数组');
    if (!['all', 'inspection', ...config.types].includes(config.category)) throw new Error('未知实体分类');
    for (const layer of [config.renderLayer, config.labelLayer, ...config.picking.occluderLayers]) if (!Number.isInteger(layer) || layer < 0 || layer > 31) throw new Error('实体渲染与拾取层必须为 0—31');
    if (!Number.isFinite(config.aggregation.distance) || config.aggregation.distance <= 0) throw new Error('人员聚合距离必须为正数');
    if (![config.picking.dragThreshold, config.picking.epsilon].every(value => Number.isFinite(value) && value >= 0)) throw new Error('拾取阈值必须为非负数');
    for (const type of config.types.filter(type => type !== 'device')) {
        const model = config.models[type];
        if (!model) throw new Error(`实体类型缺少模型配置: ${type}`);
        if (!Number.isFinite(model.scale) || model.scale <= 0 || !Number.isFinite(model.hysteresis) || model.hysteresis < 0 || model.hysteresis >= 1) throw new Error('模型比例或 LOD 滞后参数无效');
        for (const key of ['rotation', 'offset']) if (!Array.isArray(model[key]) || model[key].length !== 3 || !model[key].every(Number.isFinite)) throw new Error('模型变换需要三维有限数值');
        if (!Array.isArray(model.levels) || model.levels.some((level, index) => !level.node || !Number.isFinite(level.distance) || level.distance < 0 || index > 0 && level.distance <= model.levels[index - 1].distance)) throw new Error('LOD 节点与距离必须有效且递增');
    }
}

export const industrialTrackingMethods = [
    ...entityVisibilityMethods,
    { name: 'getStatus', title: '读取模型、标签和工业时间状态' },
    { name: 'setCategory', title: '切换实体分类', params: [{ name: 'category', type: 'string', required: true }] },
    { name: 'setEntityFilter', title: '筛选实际实体 ID', params: [{ name: 'entityIds', type: 'array', required: true }] },
    { name: 'refreshBindings', title: '重新绑定模型与工业会话' },
    { name: 'clearSelection', title: '清除实体选择' }, { name: 'getAllEntities', title: '读取实际实体列表' },
    { name: 'getTimeState', title: '读取实时或历史所有权' },
    { name: 'showHistoricalSnapshot', title: '展示历史快照', params: [{ name: 'owner', type: 'string', required: true }, { name: 'at', type: 'number', required: true }, { name: 'rows', type: 'array', required: true }] },
    { name: 'resumeLive', title: '恢复实时采样', params: [{ name: 'owner', type: 'string', required: true }] },
    { name: 'getRuntimeFollowState', title: '读取跟随所有权' },
    { name: 'beginRuntimeFollow', title: '临时接管实体跟随', params: [{ name: 'owner', type: 'string', required: true }, { name: 'id', type: 'string', required: true }] },
    { name: 'releaseRuntimeFollow', title: '释放临时跟随', params: [{ name: 'owner', type: 'string', required: true }] }
];
export const trackingEvents = ['modelReady', 'modelError', 'entityUpdate', 'entitySelected', 'entityClick', 'entityEnter', 'entityLeave', 'entityFocus', 'followChange', 'timeChange', 'entityStale', 'dataError', 'clusterExpanded', 'visibilityChange'].map(name => ({ name, title: name }));
