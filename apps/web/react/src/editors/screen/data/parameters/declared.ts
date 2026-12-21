import { record, type DataRecord } from '@w3d/screen-core';
import { apiRequestParameterKey, type ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';

export const parameterSection = {
    path: '路径参数', query: '查询参数', header: '请求头', cookie: 'Cookie 参数',
    form: '请求体字段', json: 'JSON 请求体字段', body: 'JSON 请求体',
} satisfies Record<ApiRequestParameter['location'], string>;

export function declaredRequestParameters(request: DataRecord): ApiRequestParameter[] {
    return Array.isArray(request.requestParameterDefinitions) ? request.requestParameterDefinitions : [];
}

export const browserManagedParameter = ({ location, name }: ApiRequestParameter) =>
    location === 'cookie' || location === 'header' && /^(cookie|set-cookie|proxy-authorization)$/i.test(name);

export function hasParameterValue(location: ApiRequestParameter['location'], value: unknown) {
    return value !== undefined && value !== '' && (value !== null || location === 'json' || location === 'body');
}

export function readRequestJson(value: unknown): unknown {
    if (typeof value !== 'string') return undefined;
    try { return value.trim() ? JSON.parse(value) : undefined; }
    catch { return undefined; }
}

export function readDeclaredValues(request: DataRecord, parameters = declaredRequestParameters(request)): DataRecord {
    const params = record(request.requestParams), body = record(params.Body);
    const bodyType = String(request.requestParamsBodyType);
    const json = bodyType === 'json' ? readRequestJson(body.json) : undefined;
    const headers = Object.fromEntries(Object.entries(record(params.Header)).map(([name, value]) => [name.toLowerCase(), value]));
    const groups: Record<Exclude<ApiRequestParameter['location'], 'body'>, DataRecord> = {
        path: record(params.Path), query: record(params.Params), header: headers, form: record(body[bodyType]), json: record(json), cookie: {},
    };
    return Object.fromEntries(parameters.map(parameter => {
        const { location, name } = parameter;
        const values = groups[location === 'body' ? 'json' : location];
        const key = location === 'header' ? name.toLowerCase() : name;
        return [apiRequestParameterKey(parameter), location === 'body' ? json : Object.hasOwn(values, key) ? values[key] : undefined];
    }));
}

export function writeDeclaredValues(request: DataRecord, values: DataRecord): DataRecord {
    const params = record(request.requestParams), body = { ...record(params.Body) };
    const bodyType = String(request.requestParamsBodyType);
    const json = bodyType === 'json' ? readRequestJson(body.json) : undefined;
    const groups = {
        path: { ...record(params.Path) }, query: { ...record(params.Params) }, header: { ...record(params.Header) },
        form: { ...record(body[bodyType]) }, json: { ...record(json) },
    };
    let jsonChanged = false;
    for (const parameter of declaredRequestParameters(request)) {
        const key = apiRequestParameterKey(parameter);
        if (!Object.hasOwn(values, key) || parameter.location === 'cookie') continue;
        const { location, name } = parameter, value = values[key], present = hasParameterValue(location, value);
        if (location === 'body') {
            if (present) body.json = JSON.stringify(value, null, 2);
            else delete body.json;
            continue;
        }
        const group: DataRecord = groups[location];
        if (location === 'header')
            for (const existing of Object.keys(group)) if (existing.toLowerCase() === name.toLowerCase()) delete group[existing];
        if (present) Object.defineProperty(group, name, { value, enumerable: true, writable: true, configurable: true });
        else delete group[name];
        if (location === 'json') jsonChanged = true;
    }
    if (bodyType === 'json' && jsonChanged) {
        if (Object.keys(groups.json).length) body.json = JSON.stringify(groups.json, null, 2);
        else delete body.json;
    }
    if (bodyType === 'form-data' || bodyType === 'x-www-form-urlencoded') body[bodyType] = groups.form;
    return { ...params, Params: groups.query, Header: groups.header, Path: groups.path, Body: body };
}
