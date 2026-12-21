import { asRecord, fieldPatch, mergeConfig, type Config, type W3DComponent, type W3DProject } from '../../../core/index.js';
import { applyDataSourceTransform, validateBindingPreview } from '@w3d/model';

export function resolveBindingSource(project: W3DProject, raw: Config): Config {
    if (raw.mode !== 'public-source') return raw.mode === 'websocket' ? { ...raw, url: raw.websocketUrl || raw.url } : raw;
    const values = asRecord(project.dataSourceConfig).publicDataSources, publicSource = (Array.isArray(values) ? values.map(asRecord) : []).find(source => source.id === raw.publicSourceId);
    if (!publicSource) throw new Error('公共数据源不存在');
    if (publicSource.enabled === false) throw new Error('公共数据源已停用');
    const source: Config = { ...publicSource, ...raw, mode: publicSource.mode, accessCode: publicSource.accessCode || raw.accessCode, method: publicSource.method || raw.method || 'GET', url: publicSource.mode === 'websocket' ? publicSource.websocketUrl || publicSource.url || raw.url : publicSource.url || raw.url, websocketUrl: publicSource.websocketUrl || raw.websocketUrl, timeout: publicSource.timeout || raw.timeout || 30, useGlobalUrl: raw.useGlobalUrl !== false };
    for (const key of ['params', 'headers', 'bodyParams']) source[key] = Array.isArray(publicSource[key]) && (publicSource[key] as unknown[]).length ? publicSource[key] : raw[key];
    for (const key of ['bodyType', 'body']) source[key] = publicSource[key] || raw[key];
    return source;
}
export function bindingValue(source: Config, raw: unknown, fullData?: unknown): unknown { return applyDataSourceTransform(source, raw, { fullData, throwOnTransformError: true }); }
export function bindingValidation(componentType: string, source: Config, data: unknown) { return validateBindingPreview({ componentType, source, data }); }
export function bindingProperties(source: Config): string[] { return (Array.isArray(source.bindProperties) && source.bindProperties.length ? source.bindProperties : source.bindProperty ? [source.bindProperty] : []).map(String).filter(Boolean); }
export function projectBindingValue(component: W3DComponent, source: Config, value: unknown): W3DComponent {
    let result = component;
    for (const path of bindingProperties(source)) {
        if (path.split('.').some(key => ['__proto__', 'prototype', 'constructor', 'id', 'name'].includes(key))) throw new Error('数据绑定包含不支持的属性路径：' + path);
        if (['visible', 'previewVisible', 'locked'].includes(path)) result = { ...result, [path]: typeof value === 'string' ? !['false', '0', 'off', 'no', 'hidden', 'hide', ''].includes(value.trim().toLowerCase()) : Boolean(value) };
        else if (component.type === 'PointTypeMarkerManager' && path === 'dataSnapshot') result = { ...result, config: { ...result.config, dataSnapshot: structuredClone(value) } };
        else result = { ...result, config: mergeConfig(result.config, fieldPatch(path, structuredClone(value))) };
    }
    return result;
}
export function localBindingValue(source: Config): unknown {
    const text = String(source.localDataContent || '').trim(); if (!text) throw new Error('本地数据为空');
    if (source.localDataFormat === 'text') return text;
    if (source.localDataFormat !== 'csv') return JSON.parse(text) as unknown;
    const lines = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').split('\n').filter(line => line.trim()), header = lines.shift() || '', delimiter = [',', ';', '\t'].sort((a, b) => header.split(b).length - header.split(a).length)[0];
    const row = (line: string) => { const cells: string[] = []; let cell = '', quoted = false; for (let i = 0; i < line.length; i++) { const char = line[i]; if (char === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; } else if (char === delimiter && !quoted) { cells.push(cell.trim()); cell = ''; } else cell += char; } cells.push(cell.trim()); return cells; };
    const keys = row(header).map((key, index) => key || `column_${index + 1}`); return lines.map(line => { const values = row(line); return Object.fromEntries(keys.map((key, i) => [key, values[i] ?? ''])); });
}
