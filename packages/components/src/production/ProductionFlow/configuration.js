import { createDefaultConfig } from '../../catalog/defaults/ProductionFlow.js';

export function configureProduction(value) {
    const defaults = createDefaultConfig();
    const result = { ...defaults, ...value };
    for (const key of ['camera', 'dispatch', 'display', 'branches']) result[key] = { ...defaults[key], ...value[key] };
    result.camera.productShots = { ...defaults.camera.productShots, ...value.camera?.productShots };
    if (!['overview', 'story'].includes(result.viewMode)) throw new Error('演示模式必须为 overview 或 story');
    if (!Number.isInteger(result.renderLayer) || result.renderLayer < 0 || result.renderLayer > 31) throw new Error('渲染层必须为 0–31');
    for (const value of [result.camera.near, result.camera.fov, result.camera.exposureFactor, result.dispatch.period, result.dispatch.loadSeconds, result.dispatch.travelSeconds]) {
        if (!Number.isFinite(value) || value <= 0) throw new Error('镜头及发运时长必须为有效正数');
    }
    if (result.camera.fov >= 180 || result.dispatch.period < result.dispatch.loadSeconds + result.dispatch.travelSeconds) throw new Error('视场角或包装发运周期无效');
    for (const key of ['loadingZ', 'groundY', 'radius', 'phaseOffset']) if (!Number.isFinite(result.dispatch[key])) throw new Error('发运坐标、圆角与相位必须为有效数值');
    if (result.dispatch.radius < 0 || !Array.isArray(result.dispatch.waypointIndices) || !result.dispatch.waypointIndices.length || !result.dispatch.waypointIndices.every(index => Number.isInteger(index) && index >= 0)) throw new Error('发运路径点或圆角无效');
    if (!Array.isArray(result.nodeBindings)) throw new Error('模型节点绑定必须为数组');
    const bindingIds = new Set();
    for (const binding of result.nodeBindings) {
        if (!binding || typeof binding.id !== 'string' || !binding.id || bindingIds.has(binding.id)) throw new Error('工艺节点绑定 ID 必须存在且不可重复');
        bindingIds.add(binding.id);
        if (binding.meshes !== undefined && (!Array.isArray(binding.meshes) || !binding.meshes.every(name => typeof name === 'string' && name))) throw new Error('工艺节点模型名称必须为字符串数组');
        if (binding.region !== undefined && (!Array.isArray(binding.region) || binding.region.length !== 2 || !binding.region.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)))) throw new Error('工艺节点区域必须包含两个三维坐标');
    }
    for (const view of [result.camera.opening, result.camera.closing, ...Object.values(result.camera.productShots)]) {
        for (const key of ['position', 'target']) if (!Array.isArray(view[key]) || view[key].length !== 3 || !view[key].every(Number.isFinite)) throw new Error('镜头位置和目标必须为三维坐标');
    }
    return result;
}
