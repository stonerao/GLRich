import type { Config, W3DComponent, W3DProject } from '../core/index.js';

function target(components: W3DComponent[], type: string, id: unknown, name: unknown, match: unknown, selected: string | null) {
    const list = components.filter(item => item.type === type), text = String(name || '').trim();
    let found: W3DComponent[];
    if (id) found = list.filter(item => item.id === id);
    else if (text) { const exact = list.filter(item => item.name === text); found = exact.length ? exact : list.filter(item => item.name.includes(text)); }
    else if (match === 'first' || match === 'latest') found = list.length ? [list[match === 'first' ? 0 : list.length - 1]] : [];
    else if (match === 'selected') found = list.filter(item => item.id === selected);
    else { const selection = list.find(item => item.id === selected); found = selection ? [selection] : list; }
    if (match && !['first', 'latest', 'selected'].includes(String(match))) throw new Error('无效的组件匹配方式');
    if (found.length !== 1) throw new Error(found.length ? '关联目标不唯一，请指定完整名称或组件 ID' : '未找到可关联的 ' + type + ' 组件');
    return found[0];
}
export function deviceModelBinding(project: W3DProject, selection: string | null, input: Config) {
    const device = target(project.components, 'DeviceExplodedView', input.deviceId || input.deviceComponentId || input.deviceExplodedViewId || input.id || input.componentId, input.deviceName || input.name, input.deviceMatch, selection);
    const modelId = input.modelLoaderId || input.modelId || input.modelComponentId || input.loaderId, modelName = input.modelLoaderName || input.modelName || input.loaderName;
    let model: W3DComponent;
    if (!modelId && !modelName && input.modelIndex !== undefined && input.modelIndex !== null && input.modelIndex !== '') {
        const index = Number(input.modelIndex), models = project.components.filter(item => item.type === 'ModelLoader');
        if (!Number.isInteger(index) || index < 1 || !models[index - 1]) throw new Error('模型加载器序号无效（从 1 开始）');
        model = models[index - 1];
    } else model = target(project.components, 'ModelLoader', modelId, modelName, input.modelLoaderMatch || input.modelMatch, selection);
    return { device, model, command: { type: 'update_component' as const, id: device.id, config: { selectedLoaderId: model.id, selectedNodeKeys: [] } } };
}
