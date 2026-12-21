import type { DataRecord } from '@w3d/screen-core';
import { credential, type ImportedApi } from '../../../../features/data/models/api-import/openapi';
import { apiRequestParameterKey, type ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';
import { declaredRequestParameters, readDeclaredValues, writeDeclaredValues } from '../parameters/declared';

const reserved = new Set(['__proto__', 'constructor', 'prototype']);
const bodyTypes: Record<string, string> = { json: 'json', multipart: 'form-data', 'form-urlencoded': 'x-www-form-urlencoded' };

function safeText(value: string) {
    if (/^\s*javascript:|\$\{|\{\{/i.test(value))
        throw Error('请将请求中的未解析变量或脚本标记改为实际值。');
    return value;
}

export function buildPondHttpDraft(imported: ImportedApi, current: DataRecord): DataRecord {
    const { http } = imported;
    const url = new URL(safeText(imported.urlTemplate));
    const definitions = new Map(imported.requestParameters.map(parameter => [apiRequestParameterKey(parameter), parameter]));
    const query = Object.fromEntries([...url.searchParams].flatMap(([name, value]) => {
        const parameter: ApiRequestParameter = { location: 'query', name, type: 'STRING', required: false, description: '' };
        const key = apiRequestParameterKey(parameter);
        if (credential.test(name) || reserved.has(name) || definitions.get(key)?.sensitive) return [];
        if (!definitions.has(key)) definitions.set(key, parameter);
        return value === '' ? [] : [[key, safeText(value)]];
    }));
    url.search = '';
    const requestUrl = imported.urlTemplate.split('?')[0];
    const method = http.method.toLowerCase();
    const bodyType = method === 'get' ? 'none' : bodyTypes[http.bodyType || ''] || 'none';
    const previousUrl = URL.canParse(String(current.requestUrl)) ? new URL(String(current.requestUrl)).href : '';
    const sameInterface = String(current.requestHttpType || 'get').toLowerCase() === method && previousUrl === url.href;
    const parameters = [...definitions.values()];
    const headers = Object.fromEntries((http.headers || []).filter(({ key, value, enabled, secret }) =>
        enabled !== false && !secret && !credential.test(key) && !reserved.has(key) && !value.startsWith('{{params.'))
        .map(({ key, value }) => [safeText(key), safeText(value)]));
    const request = {
        requestDataType: 1, requestContentType: 0, requestHttpType: method, requestUrl,
        requestHttpDefaults: { origin: '', headers: {} }, requestParamsBodyType: bodyType,
        requestParameterDefinitions: parameters, requestParams: { Header: headers },
    };
    const previous = sameInterface ? readDeclaredValues(current, parameters) : {};
    const known = new Set(sameInterface ? declaredRequestParameters(current).map(apiRequestParameterKey) : []);
    const reuse = Object.fromEntries(Object.entries(previous).filter(([key, value]) => value !== undefined || known.has(key)));
    // JSON 对象按声明字段同步，整段 JSON 值仅用于没有独立字段的请求体。
    if (parameters.some(parameter => parameter.location === 'json'))
        for (const key of Object.keys(reuse)) if (key.startsWith('body:')) delete reuse[key];
    return { ...request, requestParams: writeDeclaredValues(request, { ...query, ...reuse }) };
}

export function applyPondImportValues(draft: DataRecord, edits: DataRecord): DataRecord {
    for (const value of Object.values(edits)) {
        if (typeof value === 'string') safeText(value);
        else if (value && typeof value === 'object') safeText(JSON.stringify(value));
    }
    return { ...draft, requestParams: writeDeclaredValues(draft, edits) };
}
