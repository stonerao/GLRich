import { asRecord, createDocumentComponent, mergeConfig, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { AssetHost } from '@w3d/contracts';
import { selectComponentAsset } from '../assets.js';
import { normalizeW3DConfigPatch, type w3dAuthorCommands } from './commands.js';

function component(type: string, components: W3DComponent[], config: unknown, name: unknown) {
    const value = createDocumentComponent(type, components), patch = normalizeW3DConfigPatch(asRecord(config));
    if (patch.id !== undefined) throw new Error('新增组件 ID 由编辑器生成');
    value.name = String(name || patch.name || value.name).trim(); delete patch.name;
    value.config = mergeConfig(value.config, { ...patch, id: value.id, name: value.name });
    return value;
}
function performanceMode(input: Config) {
    const value = input.performanceMode ?? input.enablePerformanceMode ?? input.performanceOptimization ?? input.enablePerformanceOptimization;
    if (value !== undefined && value !== null && value !== '') {
        if (typeof value === 'boolean') return value;
        const text = String(value).trim().toLowerCase();
        if (['true', '1', 'yes', 'on', 'enable', 'enabled', 'open', '开启', '启用', '打开'].includes(text)) return true;
        if (['false', '0', 'no', 'off', 'disable', 'disabled', 'close', '关闭', '禁用'].includes(text)) return false;
        throw new Error('无效的性能模式');
    }
    const text = String(input.rawText || input.commandText || input.text || '');
    return /(性能优化|性能模式|优化模式|performance\s*mode)/i.test(text) ? !/(关闭|禁用|不开|不要|取消|off|disable|disabled|false)/i.test(text) : undefined;
}
export async function prepareDeviceSetup(session: W3DSession, projectId: string, input: Config, host: AssetHost, signal: AbortSignal): Promise<ReturnType<typeof w3dAuthorCommands>> {
    const snapshot = session.getSnapshot(), keyword = String(input.keyword || input.assetName || input.modelAssetName || input.searchKeyword || '').trim();
    const assetId = input.assetId ?? input.resourceId;
    if (!keyword && assetId === undefined) throw new Error('请指定模型资源名称或资源 ID');
    const model = component('ModelLoader', snapshot.document.components, input.modelConfig, input.modelLoaderName), performance = performanceMode(input);
    if (performance !== undefined) model.config.performanceMode = performance;
    const device = component('DeviceExplodedView', [...snapshot.document.components, model], input.deviceConfig, input.deviceName), distance = input.distanceFactor ?? input.distance ?? input.distanceParam;
    if (distance !== undefined && distance !== null) { if (!Number.isFinite(Number(distance))) throw new Error('无效的设备分解距离'); device.config.distanceFactor = Number(distance); }
    const project = { ...snapshot.document, components: [...snapshot.document.components, model, device] };
    const asset = await selectComponentAsset(project, model.id, projectId, { keyword, assetName: input.assetName || keyword, ...(assetId !== undefined ? { assetId } : {}), scope: input.scope || 'public', field: 'url', category: 'model', ...(input.projectId !== undefined ? { projectId: input.projectId } : {}) }, host, signal, () => session.getSnapshot().document === snapshot.document);
    device.config = { ...device.config, selectedLoaderId: model.id, selectedNodeKeys: [] };
    return { commands: [{ type: 'add_component', component: model }, asset.command, { type: 'add_component', component: device }], componentId: device.id, openProperties: true, openSection: 'deviceexplodedview', startDeviceId: device.id, modelLoaderId: model.id,
        result: { modelLoaderId: model.id, deviceId: device.id, selectedLoaderId: model.id, asset: asset.asset } };
}
