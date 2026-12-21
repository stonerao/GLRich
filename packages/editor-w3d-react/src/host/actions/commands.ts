import { asRecord, createDocumentComponent, saveComponentDataSource, type Config, type W3DCommand, type W3DComponent, type W3DSession } from '../../core/index.js';
import { componentEventCommand } from '../events.js';
import { deviceModelBinding } from '../device.js';

export const w3dAuthorTools = ['w3d.add_component', 'w3d.update_component', 'w3d.toggle_visibility', 'w3d.update_camera', 'w3d.update_background', 'w3d.toggle_grid', 'w3d.update_renderer', 'w3d.update_scene_config', 'w3d.update_data_binding', 'w3d.add_event', 'w3d.update_event', 'w3d.select_component_asset', 'w3d.bind_device_exploded_view_model', 'w3d.setup_device_exploded_view_with_model'] as const;
export function findW3DComponent(session: W3DSession, input: Config, useSelection = false): W3DComponent {
    const snapshot = session.getSnapshot(), components = snapshot.document.components;
    const id = input.id || input.componentId;
    if (id) { const found = components.find(item => item.id === id); if (!found) throw new Error('目标三维组件已不存在'); return found; }
    if (typeof input.index === 'number') { const found = Number.isInteger(input.index) ? components[input.index] : undefined; if (!found) throw new Error('三维组件序号无效'); return found; }
    const target = String(input.name || input.target || input.query || (useSelection ? snapshot.selection : '') || '').trim();
    const candidates = components.filter(item => !input.type || item.type === input.type);
    const exact = candidates.filter(item => item.id === target || item.name === target), found = target ? exact.length ? exact : candidates.filter(item => item.name.includes(target)) : candidates;
    if ((!target && !input.type) || found.length !== 1) throw new Error(found.length > 1 ? '三维组件名称不唯一，请指定完整名称' : '未找到目标三维组件');
    return found[0];
}
export function normalizeW3DConfigPatch(config: Config): Config {
    const next: Config = {};
    for (const [path, raw] of Object.entries(config).sort(([a], [b]) => Number(a.includes('.')) - Number(b.includes('.')))) {
        const keys = path.split('.').map(key => key.trim()).filter(Boolean);
        if (!keys.length || keys.some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) throw new Error('配置字段不安全');
        let parent = next;
        for (const key of keys.slice(0, -1)) { parent[key] = asRecord(parent[key]); parent = parent[key] as Config; }
        parent[keys[keys.length - 1]] = raw && typeof raw === 'object' && !Array.isArray(raw) ? normalizeW3DConfigPatch(raw as Config) : structuredClone(raw);
    }
    return next;
}
function vector(value: unknown): number[] {
    const values = Array.isArray(value) ? value : ['x', 'y', 'z'].map(key => asRecord(value)[key]);
    if (values.length !== 3 || !values.every(item => typeof item === 'number' && Number.isFinite(item))) throw new Error('相机向量必须包含三个有效数值');
    return values as number[];
}
export function w3dAuthorCommands(session: W3DSession, tool: string, input: Config, meshCount = 0): { commands: W3DCommand[]; componentId?: string; select?: boolean; openProperties?: boolean; openSection?: string; startDeviceId?: string; modelLoaderId?: string; result?: Config } {
    const snapshot = session.getSnapshot();
    if (tool === 'w3d.bind_device_exploded_view_model') {
        const binding = deviceModelBinding(snapshot.document, snapshot.selection, input);
        return { commands: [binding.command], componentId: binding.device.id, openProperties: true, openSection: 'deviceexplodedview', result: { deviceId: binding.device.id, selectedLoaderId: binding.model.id, modelLoaderId: binding.model.id } };
    }
    if (tool === 'w3d.add_component') {
        const component = createDocumentComponent(String(input.type || ''), snapshot.document.components);
        const config = normalizeW3DConfigPatch(asRecord(input.config)), name = String(input.name || config.name || component.name).trim();
        component.name = name; component.config = { ...component.config, id: component.id, name };
        if (config.id !== undefined) throw new Error('新增组件 ID 由编辑器生成');
        delete config.name;
        return { commands: [{ type: 'add_component', component }, { type: 'update_component', id: component.id, config }], componentId: component.id, select: input.select !== false, openProperties: input.openProperties === true };
    }
    if (tool === 'w3d.update_component') {
        const component = findW3DComponent(session, input, true), config = normalizeW3DConfigPatch(asRecord(input.config));
        if (config.id !== undefined && config.id !== component.id) throw new Error('不能修改组件 ID');
        const commands: W3DCommand[] = [];
        if (typeof config.name === 'string') { commands.push({ type: 'update_component_state', id: component.id, patch: { name: config.name } }); delete config.name; }
        commands.push({ type: 'update_component', id: component.id, config });
        return { commands, componentId: component.id };
    }
    if (tool === 'w3d.toggle_visibility') {
        const component = findW3DComponent(session, input, true);
        return { commands: [{ type: 'update_component_state', id: component.id, patch: { visible: typeof input.visible === 'boolean' ? input.visible : !component.visible } }], componentId: component.id };
    }
    if (tool === 'w3d.update_data_binding') {
        const component = findW3DComponent(session, input, true), raw = asRecord(input.dataBinding || input.binding), prior = asRecord(component.dataBinding);
        if (!Array.isArray(raw.sources)) throw new Error('数据绑定缺少 sources 列表');
        const existing = (Array.isArray(prior.sources) ? prior.sources : []).map(asRecord);
        let binding: Config = { ...structuredClone(raw), sources: [] };
        for (const value of raw.sources) {
            const source = asRecord(value), previous = existing.find(item => item.id === source.id);
            binding = saveComponentDataSource(binding, { runOnLoad: false, ...source, id: previous?.id || crypto.randomUUID() });
        }
        return { commands: [{ type: 'update_data_binding', id: component.id, expectedBinding: component.dataBinding, binding }], componentId: component.id, result: { sourceIds: (binding.sources as Config[]).map(source => source.id) } };
    }
    if (tool === 'w3d.add_event' || tool === 'w3d.update_event') {
        const component = findW3DComponent(session, input, true), prepared = componentEventCommand(component, input, tool === 'w3d.update_event', meshCount);
        return { commands: [prepared.command], componentId: component.id, result: { eventId: prepared.eventId } };
    }
    let config: Config;
    if (tool === 'w3d.update_camera') {
        const camera = { ...(input.position !== undefined ? { position: vector(input.position) } : {}), ...(input.lookAt !== undefined ? { lookAt: vector(input.lookAt) } : {}) };
        const target = camera.lookAt;
        config = { camera, ...(target ? { controls: { target: { x: target[0], y: target[1], z: target[2] } } } : {}) };
    } else if (tool === 'w3d.update_scene_config') {
        const section = String(input.section || '');
        if (!['renderer', 'camera', 'controls', 'lighting', 'background', 'helpers', 'performance', 'loading'].includes(section)) throw new Error('不支持的场景设置分区');
        const patch = normalizeW3DConfigPatch(asRecord(input.config));
        if (!Object.keys(patch).length) throw new Error('场景设置不能为空');
        config = { [section]: patch };
    } else if (tool === 'w3d.update_background') config = { background: Object.fromEntries(['type', 'color', 'gradientTop', 'gradientBottom', 'imageUrl', 'hdrUrl'].filter(key => input[key] !== undefined).map(key => [key, input[key]])) };
    else if (tool === 'w3d.toggle_grid') config = { helpers: { grid: { enabled: input.enabled } } };
    else if (tool === 'w3d.update_renderer') config = { renderer: Object.fromEntries(['shadowEnabled', 'antialias'].filter(key => input[key] !== undefined).map(key => [key, input[key]])) };
    else throw new Error('此三维作者动作尚未接入：' + tool);
    return { commands: [{ type: 'update_scene', config }] };
}
