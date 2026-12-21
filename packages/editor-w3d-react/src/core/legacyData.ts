import type { Config } from './types.js';

export function legacyDataSourceDraft(source?: Config): Config { return structuredClone({ name: '', url: '', method: 'GET', targetProperty: '', params: [], headers: [], body: '', dataPath: 'data', callback: '', ...source, id: source?.id || 'ds_' + crypto.randomUUID() }); }
export function isLegacyDataSourceValid(source: Config) { return Boolean(source.name && source.url && source.targetProperty); }
export function legacyDataSourcePayload(source: Config): Config {
    if (!isLegacyDataSourceValid(source)) throw new Error('请填写数据源名称、请求地址和绑定属性');
    return structuredClone(source);
}
