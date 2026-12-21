import type { Config, W3DComponent, W3DProject } from './types.js';
import { asRecord } from './document.js';

export interface ComponentDataBindingCommand { type: 'update_data_binding'; id: string; binding: Config; expectedBinding?: unknown }
export interface ProjectDataSourceCommand { type: 'update_data_source_config'; config: Config; expectedConfig?: unknown }
export function updateProjectDataSources(project: W3DProject, command: ProjectDataSourceCommand): W3DProject {
    if (Object.hasOwn(command, 'expectedConfig') && project.dataSourceConfig !== command.expectedConfig) throw new Error('全局或公共数据源已变化，请重新打开配置');
    return { ...project, dataSourceConfig: structuredClone(command.config) };
}
export function createPublicDataSource(mode = 'data-access'): Config {
    return { id: crypto.randomUUID(), name: '', mode, enabled: true, description: '', accessCode: '', method: 'GET', url: '', params: [], headers: [], bodyType: 'none', bodyParams: [], body: '', timeout: 30, websocketUrl: '', socketProtocol: '', socketMessage: '', socketWaitForMessage: false, autoReconnect: true, reconnectPeriod: 3000, heartbeatEnabled: false, heartbeatInterval: 30000, heartbeatMessage: '', runOnLoad: true };
}
export function savePublicDataSource(config: Config, source: Config): Config {
    const existing = (Array.isArray(config.publicDataSources) ? config.publicDataSources : []).map(asRecord), prior = existing.find(item => item.id === source.id), saved: Config = { ...prior, ...source, name: String(source.name || '').trim(), description: String(source.description || '').trim(), mode: String(source.mode || 'data-access'), enabled: source.enabled !== false, method: String(source.method || 'GET').toUpperCase(), accessCode: String(source.accessCode || '').trim(), url: String(source.url || '').trim(), websocketUrl: String(source.websocketUrl || '').trim() };
    if (!saved.id) throw new Error('公共接口 ID 不能为空');
    if (!saved.name) throw new Error('请先填写接口名称');
    if (!['data-access', 'http', 'websocket'].includes(String(saved.mode))) throw new Error('请选择支持的公共接口类型');
    if (saved.mode === 'data-access' && !saved.accessCode) throw new Error('请选择数据接入');
    if (saved.mode === 'http' && !saved.url) throw new Error('请填写请求地址');
    if (saved.mode === 'websocket' && !saved.websocketUrl) throw new Error('请填写 WebSocket 地址');
    const normalized: Config = structuredClone(saved);
    for (const [key, minimum, fallback] of [['timeout', 1, 30], ['reconnectPeriod', 1000, 3000], ['heartbeatInterval', 1000, 30000]] as const) normalized[key] = Number.isFinite(Number(saved[key])) ? Math.max(minimum, Number(saved[key])) : fallback;
    for (const key of ['params', 'headers', 'bodyParams']) normalized[key] = (Array.isArray(source[key]) ? source[key] : []).map(asRecord).filter(item => String(item.key || '').trim()).map(item => ({ ...item, key: String(item.key).trim(), value: item.value ?? '' }));
    return { ...config, publicDataSources: prior ? existing.map(item => item.id === saved.id ? normalized : item) : [...existing, normalized] };
}
export function updateComponentDataBinding(project: W3DProject, component: W3DComponent, command: ComponentDataBindingCommand): W3DProject {
    if (Object.hasOwn(command, 'expectedBinding') && component.dataBinding !== command.expectedBinding) throw new Error('组件数据绑定已变化，请重新打开配置');
    return { ...project, components: project.components.map(item => item === component ? { ...item, dataBinding: structuredClone(command.binding) } : item) };
}
export function saveComponentDataSource(binding: Config, source: Config): Config {
    const paths = (Array.isArray(source.bindProperties) && source.bindProperties.length ? source.bindProperties : source.bindProperty ? [source.bindProperty] : []).map(String).filter(Boolean), methods = Array.isArray(source.methodBindings) ? source.methodBindings.map(asRecord) : [asRecord(source.methodBinding)];
    if (!paths.length && !methods.some(item => item.enabled && item.methodName)) throw new Error('请至少配置一个绑定属性或方法');
    if (paths.some(path => path.split('.').some(key => ['__proto__', 'prototype', 'constructor', 'id', 'name'].includes(key)))) throw new Error('请选择有效的组件绑定属性');
    if (source.mode === 'local' && !String(source.localDataContent || '').trim()) throw new Error('请输入本地数据');
    if (source.mode === 'data-access' && !String(source.accessCode || '').trim()) throw new Error('请选择数据接入');
    if (source.mode === 'public-source' && !String(source.publicSourceId || '').trim()) throw new Error('请选择公共接口');
    if (['http', 'websocket', 'mqtt'].includes(String(source.mode)) && !source.url && source.useGlobalUrl === false) throw new Error('请输入数据源地址');
    if (source.mode === 'mqtt' && !source.mqttTopic) throw new Error('请输入 MQTT Topic');
    const saved = { ...source, bindProperties: paths, bindProperty: paths[0] || '' }, existing = Array.isArray(binding.sources) ? binding.sources : [], primary = paths[0]; let replaced = false;
    const sources = existing.map(value => { const row = asRecord(value); if (row.id === source.id) { replaced = true; return saved; } const prior = Array.isArray(row.bindProperties) && row.bindProperties.length ? row.bindProperties[0] : row.bindProperty; return primary && prior === primary ? { ...row, bindProperty: '', bindProperties: [] } : value; });
    return { ...binding, sources: replaced ? sources : [...sources, saved] };
}
