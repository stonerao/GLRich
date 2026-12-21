import { record, type DataRecord } from '@w3d/screen-core';
import type { AccessDefinition, AccessParameter } from '../../../../api/data-access';

export const accessTypes = [{ value: 'all', label: '全部' }, { value: 'db', label: '数据库' }, { value: 'file', label: '文件引入' }, { value: 'http', label: 'HTTP 请求' }];
export const parameterSections = [{ value: 'params', label: 'Params', hint: '请求参数。' }, { value: 'headers', label: 'Headers', hint: '请求头模板参数。' }, { value: 'body', label: 'Body', hint: '请求体模板参数。' }] as const;
export type AccessParameterSection = typeof parameterSections[number]['value'];
function templateHasParameter(value: unknown, name: string) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('\\{\\{\\s*params\\.' + escaped + '\\s*\\}\\}').test(String(value || ''));
}
function pairsHaveParameter(value: unknown, name: string) {
    return (Array.isArray(value) ? value : []).map(record).some(item => String(item.key || '').trim() === name || templateHasParameter(item.key, name) || templateHasParameter(item.value, name));
}
function parameterInPairs(value: unknown, name: string) {
    return (Array.isArray(value) ? value : []).map(record).some(item => item.enabled !== false &&
        (templateHasParameter(item.key, name) || templateHasParameter(item.value, name)));
}
export function addAccessParameter(config: DataRecord, section: AccessParameterSection, name: string, value: string) {
    const parameters = (Array.isArray(config.inputParams) ? config.inputParams : []) as AccessParameter[];
    if (!/^[A-Za-z_]\w{0,99}$/.test(name) || ['__proto__', 'constructor', 'prototype'].includes(name)) {
        throw Error('参数名需以英文字母或下划线开头，只能包含英文字母、数字和下划线。');
    }
    if (parameters.some(item => String(item.name || '').trim() === name)) throw Error('当前数据源已有同名参数。');
    const http = record(config.httpConfig), method = String(http.method || 'GET').toUpperCase(), type = accessType(config);
    if (section === 'headers' && !parameterInPairs(http.headers, name)) throw Error('请填写请求头模板中已使用的参数名。');
    if (section === 'body') {
        const form = http.bodyType === 'form-urlencoded' || http.bodyType === 'multipart';
        const bound = form ? parameterInPairs(http.bodyParams, name) : http.bodyType !== 'none' && templateHasParameter(http.bodyText, name);
        if (['GET', 'DELETE'].includes(method) || !bound) throw Error('请填写当前请求体模板中已使用的参数名。');
    }
    if (section === 'params' && type !== 'http' && (config.mode || 'table') === 'table' && !['page', 'pageSize'].includes(name)) {
        throw Error('表查询使用数据集已有的筛选参数。可添加 page 或 pageSize 调整分页。');
    }
    if (section === 'params' && type === 'http' && method !== 'GET' &&
        !templateHasParameter(http.url, name) && !parameterInPairs(http.queryParams, name)) {
        throw Error('请填写 URL 或查询模板中已使用的参数名。');
    }
    const parameter: AccessParameter = { name, type: 'string', valueSource: 'manual', controlType: 'input', section, local: true };
    return { ...config, inputParams: [...parameters, parameter], parameters: { ...record(config.parameters), [name]: value } };
}
export function sectionParameters(config: DataRecord, section: string) {
    const http = record(config.httpConfig), parameters = (Array.isArray(config.inputParams) ? config.inputParams : []) as AccessParameter[];
    return parameters.filter(parameter => {
        if (parameterSections.some(section => section.value === parameter.section)) return parameter.section === section;
        if (accessType(config) !== 'http') return section === 'params';
        const name = String(parameter.name || '').trim();
        if (!name) return section === 'params';
        const header = pairsHaveParameter(http.headers, name);
        const body = String(http.method || 'GET').toUpperCase() !== 'GET' && (pairsHaveParameter(http.bodyParams, name) || templateHasParameter(http.bodyText, name));
        if (section === 'headers') return header;
        if (section === 'body') return body;
        return templateHasParameter(http.url, name) || pairsHaveParameter(http.queryParams, name) || !header && !body;
    });
}
export function accessType(item: DataRecord) {
    return String(item.sourceType || (item.httpConfig ? 'http' : item.fileSourceId || item.physicalTableName ? 'file' : 'db'));
}
export function accessSubtitle(item: DataRecord) {
    const type = accessType(item);
    if (type === 'http') return String(record(item.httpConfig).method || 'GET') + ' ' + String(record(item.httpConfig).url || '未配置 URL');
    return String(type === 'file' ? item.physicalTableName || item.fileSourceId || item.tableName || '未指定文件表' : item.tableName || item.dbCode || '未指定数据库表');
}
export function filterAccesses(items: AccessDefinition[], type: string, search: string) {
    const keyword = search.trim().toLowerCase();
    return items.filter(item => (type === 'all' || accessType(item) === type) && [item.accessName, item.accessCode, item.dbCode, item.fileSourceId, item.physicalTableName, item.tableName, item.mode, item.resultType, item.remark, accessSubtitle(item), accessTypes.find(type => type.value === accessType(item))?.label, item.status === 1 ? '启用' : '禁用'].filter(Boolean).join(' ').toLowerCase().includes(keyword));
}
export function selectAccess(request: DataRecord, source?: AccessDefinition): DataRecord {
    const current = record(request.dataAccessConfig), code = source?.accessCode;
    const { fixedBinding, blueprintOutput, ...other } = current;
    const same = code && code === (current.accessCode || request.requestDataAccessCode);
    const inputParams = structuredClone(same && Array.isArray(current.inputParams) ? current.inputParams : source?.inputParams || []) as AccessParameter[];
    const parameters = same ? structuredClone(record(current.parameters)) : {};
    for (const param of inputParams) if (parameters[param.name] === undefined && param.defaultValue !== undefined) parameters[param.name] = structuredClone(param.defaultValue);
    return { requestDataAccessCode: code, dataAccessConfig: { ...other, ...(same && fixedBinding ? { fixedBinding } : {}),
        ...(same && blueprintOutput ? { blueprintOutput } : {}), accessCode: code, accessName: source?.accessName || '', sourceType: source ? accessType(source) : undefined,
        dbCode: source?.dbCode, fileSourceId: source?.fileSourceId, physicalTableName: source?.physicalTableName, httpConfig: structuredClone(source?.httpConfig), mode: source?.mode, tableName: source?.tableName,
        outputFields: structuredClone(source?.outputFields || []), resultType: source?.resultType, inputParams, parameters } };
}
export function updateAccessParameters(config: DataRecord, previous: AccessParameter[], next: AccessParameter[]) {
    const original = record(config.parameters), parameters = { ...original };
    previous.forEach((parameter, index) => {
        if (next.includes(parameter)) return;
        const replacement = next.length === previous.length ? next[index] : undefined;
        if (!next.some(item => item.name === parameter.name)) delete parameters[parameter.name];
        if (replacement && replacement.name !== parameter.name && Object.hasOwn(original, parameter.name)) parameters[replacement.name] = original[parameter.name];
        if (replacement?.name === parameter.name && JSON.stringify(original[parameter.name]) === JSON.stringify(parameter.defaultValue) &&
            JSON.stringify(replacement.defaultValue) !== JSON.stringify(parameter.defaultValue)) {
            parameters[parameter.name] = replacement.defaultValue;
        }
    });
    for (const parameter of next) if (parameters[parameter.name] === undefined && parameter.defaultValue !== undefined) parameters[parameter.name] = structuredClone(parameter.defaultValue);
    return { ...config, inputParams: next, parameters };
}
