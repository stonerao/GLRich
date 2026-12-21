import { record, type DataRecord } from '@w3d/screen-core';
import { apiRequestParameterKey, type ApiRequestParameter } from '../../../../features/data/models/api-import/request-parameters';
import { browserManagedParameter, hasParameterValue, parameterSection } from './declared';

function resolvedValue(location: ApiRequestParameter['location'], value: unknown) {
    if (typeof value === 'string' && /^\{\{\s*[a-zA-Z_][a-zA-Z0-9_.:-]*\s*\}\}$/.test(value)) return false;
    return location === 'json' || location === 'body' ? value !== undefined : hasParameterValue(location, value);
}

export function populateRequestPath(url: string, parameters: ApiRequestParameter[], values: DataRecord) {
    const pathNames = new Set(parameters.filter(parameter => parameter.location === 'path').map(parameter => parameter.name));
    if (!pathNames.size) return url;
    return url.replace(/(?<!\{)\{([^{}]+)\}(?!\})/g, (match, name: string) => {
        if (!pathNames.has(name)) return match;
        const value = Object.hasOwn(values, name) ? values[name] : undefined;
        if (!resolvedValue('path', value) || !['string', 'number', 'boolean'].includes(typeof value))
            throw Error('请填写路径参数「' + name + '」');
        return encodeURIComponent(String(value));
    });
}

export function effectiveParameters(values: DataRecord, parameters: ApiRequestParameter[], location: 'query' | 'header' | 'form') {
    const declared = new Set(parameters.filter(parameter => parameter.location === location).map(apiRequestParameterKey));
    if (!declared.size) return values;
    return Object.fromEntries(Object.entries(values).flatMap(([name, value]) => {
        if (!declared.has(apiRequestParameterKey({ location, name }))) return [[name, value]];
        if (!resolvedValue(location, value)) return [];
        return [[name, location === 'header' ? String(value) : value]];
    }));
}

export function assertRequiredParameters(parameters: ApiRequestParameter[], query: DataRecord, headers: DataRecord,
    bodyType: string, form: DataRecord, json: unknown) {
    const header = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
    const groups = { query, header, form, json: record(json) };
    const missing = parameters.filter(parameter => {
        const { location, name, required } = parameter;
        if (!required || location === 'path' || location === 'cookie' || browserManagedParameter(parameter)) return false;
        if (location === 'body') return bodyType === 'json' && json === undefined;
        if (location === 'json' && (bodyType !== 'json' || json === undefined)) return false;
        if (location === 'form' && bodyType !== 'form-data' && bodyType !== 'x-www-form-urlencoded') return false;
        const key = location === 'header' ? name.toLowerCase() : name;
        const values = groups[location];
        return !Object.hasOwn(values, key) || !resolvedValue(location, values[key]);
    });
    if (missing.length)
        throw Error('请填写必填参数：' + missing.map(({ location, name }) => parameterSection[location] + '「' + name + '」').join('、'));
}
