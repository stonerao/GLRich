import type { AssetHost, AssetScope } from '@w3d/contracts';
import { asRecord, createDocumentComponent, type Config, type W3DCommand, type W3DComponent, type W3DSession } from '../../core/index.js';
import { componentAssetPatch } from '../../ui/properties/assets.js';
import { assetFormat } from '../../ui/assets/use.js';
import { selectComponentAsset } from '../assets.js';

const factoryLayout = [
    { resource: '分拣工厂', name: '分拣工厂', x: -24, z: 0, size: 46, angle: 0 },
    { resource: '模组装配生产线', name: '模组装配线 A', x: 25, z: -11, size: 34, angle: 0 },
    { resource: '模组装配生产线', name: '模组装配线 B', x: 25, z: -4, size: 34, angle: 0 },
    { resource: '焊接机器人手臂', name: '焊接机器人 A', x: 19, z: 8, size: 3.7, angle: Math.PI / 2 },
    { resource: '焊接机器人手臂', name: '焊接机器人 B', x: 30, z: 8, size: 3.7, angle: -Math.PI / 2 },
    { resource: '燃油叉车', name: '物流叉车', x: 12, z: 23, size: 4.4, angle: Math.PI / 2 },
];

export function modelLibraryScope(value: unknown, fallback: AssetScope): AssetScope {
    if (value === undefined) return fallback;
    if (value !== 'project' && value !== 'public' && value !== 'all') throw new Error('无效的模型库范围');
    return value;
}

export async function listSceneModels(host: AssetHost, projectId: string, input: Config, signal: AbortSignal) {
    if (!host.list) throw new Error('当前宿主未提供模型库');
    const scope = modelLibraryScope(input.scope, 'all'), keyword = typeof input.keyword === 'string' ? input.keyword.trim() : '';
    const result = await host.list({ projectId, category: 'model', scope, keyword, page: 1, pageSize: 20 });
    signal.throwIfAborted();
    return { scope, keyword, total: result.total, models: result.data.map(asset => ({ name: asset.name, format: assetFormat(asset), scope: asset.metadata?.scope })) };
}

export async function prepareModelScene(session: W3DSession, projectId: string, input: Config, host: AssetHost, signal: AbortSignal) {
    if (!host.list) throw new Error('当前宿主未提供模型库');
    const layout = input.layout ?? 'showcase';
    if (layout !== 'factory' && layout !== 'showcase') throw new Error('无效的模型场景布局');
    const names = Array.isArray(input.models) ? input.models.map(value => typeof value === 'string' ? value.trim() : '') : [];
    if (input.models !== undefined && (!Array.isArray(input.models) || names.length < 1 || names.length > 8 || names.some(name => !name))) throw new Error('请提供 1 到 8 个模型名称');
    const factory = layout === 'factory' && !names.length;
    if (!factory && !names.length) throw new Error('请提供要摆放的模型名称');
    const scope = modelLibraryScope(input.scope, factory ? 'public' : 'all');
    const before = session.getSnapshot().document, components = [...before.components];
    const isCurrent = () => session.getSnapshot().document === before;
    const check = () => { signal.throwIfAborted(); if (!isCurrent()) throw new Error('场景已变化，请重新生成操作计划'); };
    const add = (type: string, name: string, config: Config) => {
        const component = createDocumentComponent(type, components);
        let uniqueName = name, index = 2;
        while (components.some(item => item.name === uniqueName)) uniqueName = `${name} ${index++}`;
        component.name = uniqueName;
        component.config = { ...component.config, ...config, id: component.id, name: uniqueName };
        components.push(component);
        return component;
    };
    const columns = Math.min(names.length, 4), rows = Math.ceil(names.length / 4);
    const width = factory ? 102 : columns * 14 + 4, depth = factory ? 56 : rows * 14 + 4;
    const occupiedRight = before.components.reduce((right, component) => {
        const position = component.config.position;
        const x = Number(Array.isArray(position) ? position[0] : asRecord(position).x) || 0;
        return Math.max(right, x + (Number(component.config.targetSize) || 0) / 2);
    }, 0);
    const center = before.components.length ? occupiedRight + width / 2 + 24 : 0;
    const floor = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, color: string) => add('Mesh', name, {
        position: [center + x, y, z], geometry: { type: 'Box', width: w, height: h, depth: d },
        material: { type: 'MeshStandardMaterial', color, roughness: 0.88, metalness: 0.04 }, castShadow: false, receiveShadow: true,
    });
    floor(factory ? '厂区基座' : '模型展示地坪', 0, -0.42, 0, width, 0.8, depth, '#495460');
    if (factory) {
        floor('装配区地坪', 25, 0, -2, 44, 0.1, 34, '#6c7981');
        floor('物流车道', 0, 0, 22, 98, 0.06, 9, '#333c48');
        for (const z of [17.64, 26.36]) floor('物流车道标线', 0, 0.035, z, 98, 0.01, 0.16, '#d8a943');
    }
    const slots = factory ? factoryLayout : names.map((resource, index) => ({
        resource, name: resource, x: (index % 4 - (columns - 1) / 2) * 14,
        z: (Math.floor(index / 4) - (rows - 1) / 2) * 14, size: 10, angle: 0,
    }));
    const defaultAssets = new Map(factory ? [...new Set(slots.map(slot => slot.resource))].map(name => [name, host.list!({ projectId, category: 'model', scope, keyword: name, page: 1, pageSize: 20 })]) : []);
    const modelComponents: W3DComponent[] = [];
    await Promise.all(slots.map(async slot => {
        const model = add('ModelLoader', slot.name, { position: [center + slot.x, 0.06, slot.z], rotation: [0, slot.angle, 0],
            sizeMode: 'fit', targetSize: slot.size, anchorMode: 'ground-center', castShadow: true, receiveShadow: true });
        modelComponents.push(model);
        if (factory) {
            // 预设使用目录排序最靠前的同名可加载资产，用户指定的模型仍要求唯一匹配。
            const result = await defaultAssets.get(slot.resource)!;
            const asset = result.data.find(item => item.category === 'model' && item.name === slot.resource && item.url && assetFormat(item));
            if (!asset) throw new Error(`模型库缺少可加载的「${slot.resource}」`);
            model.config = { ...model.config, ...componentAssetPatch(model, 'url', asset) };
        } else {
            const selected = await selectComponentAsset({ ...before, components }, model.id, projectId, { keyword: slot.resource, assetMatch: 'exact', scope }, host, signal, isCurrent);
            if (selected.command.type !== 'update_component' || !selected.command.config.format) throw new Error(`「${slot.resource}」不是可加载的三维模型`);
            model.config = { ...model.config, ...selected.command.config };
        }
    }));
    check();
    const reach = Math.max(width, depth), lookAt = [center, 0.8, 2];
    const config: Config = {
        camera: { type: 'perspective', position: [center + reach * 0.72, reach * 0.72, reach * 0.88], lookAt, fov: 40, zoom: 1 },
        controls: { target: { x: center, y: 0.8, z: 2 } },
        ...(!before.components.length ? { background: { type: 'gradient', gradientTop: '#28394d', gradientBottom: '#131d2a' }, helpers: { grid: { enabled: false } } } : {}),
    };
    const commands: W3DCommand[] = components.slice(before.components.length).map(component => ({ type: 'add_component', component }));
    commands.push({ type: 'update_scene', config });
    return { commands, select: false, readyModelIds: modelComponents.map(model => model.id), result: { models: modelComponents.map(({ id, name }) => ({ id, name })), layout: factory ? 'factory' : 'showcase' } };
}
