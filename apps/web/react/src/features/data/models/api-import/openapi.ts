import type { HttpConfig, HttpPair } from '../../../../api/data-access';
import type { ModelField, ModelParameter } from '../../../../api/models';
import { apiRequestParameterKey, type ApiRequestParameter } from './request-parameters';
import {
    asEntry, asList, kind, mediaExample, parameterName, parameterReference, parameterType,
    readReference, readSchema, responseFields, responseLocations, str, type Entry,
} from './schema';

export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
export const credential = /^(authorization|proxy-authorization|cookie|set-cookie|password|token|access[-_]?token|api[-_]?key|x[-_]api[-_]?key|client[-_]?secret)$/i;

export interface ApiOperation {
    method: string;
    path: string;
    title: string;
    baseUrl: string;
    root: Entry;
    pathItem: Entry;
    definition: Entry;
}

export interface ImportedApi {
    http: HttpConfig;
    urlTemplate: string;
    requestParameters: ApiRequestParameter[];
    parameters: ModelParameter[];
    fields: ModelField[];
    sample?: unknown;
    paths: string[];
    warnings: string[];
}

function baseUrl(root: Entry, item: Entry, operation: Entry) {
    if (root.swagger === '2.0') {
        const host = str(root.host), base = str(root.basePath), scheme = str(asList(operation.schemes ?? root.schemes)[0]);
        return host ? (scheme || 'https') + '://' + host + base : base;
    }
    const server = asEntry(asList(operation.servers ?? item.servers ?? root.servers)[0]);
    return str(server.url).replace(/\{([^{}]+)\}/g, (match, name: string) =>
        String(asEntry(asEntry(server.variables)[name]).default ?? match));
}

export function openApiOperations(input: unknown) {
    const root = asEntry(input), paths = asEntry(root.paths);
    if (root.swagger !== '2.0' && !/^3(?:\.|$)/.test(str(root.openapi))) {
        throw Error('请选择 OpenAPI 3.x 或 Swagger 2.0 接口文档。');
    }
    const operations: ApiOperation[] = [];
    for (const [path, raw] of Object.entries(paths)) {
        if (!path.startsWith('/')) continue;
        const pathItem = readReference(raw, root, new Set());
        for (const method of methods) {
            const definition = asEntry(pathItem[method.toLowerCase()]);
            if (!Object.keys(definition).length) continue;
            operations.push({ method, path, root, pathItem, definition, baseUrl: baseUrl(root, pathItem, definition),
                title: str(definition.summary) || str(definition.operationId) || path });
        }
    }
    if (!operations.length) throw Error('文档中没有可导入的 GET、POST、PUT、PATCH 或 DELETE 接口。');
    return operations;
}

function jsonMedia(content: Entry) {
    return Object.entries(content).find(([type]) => /(?:\/|\+)json(?:\s*;|$)/i.test(type));
}

export function buildApiImport(operation: ApiOperation, address: string, selectedPath?: string): ImportedApi {
    const { root, definition, pathItem, method } = operation;
    const warnings = new Set<string>();
    const resolve = (value: unknown) => readReference(value, root, warnings);
    const schemaOf = (value: unknown) => readSchema(value, root, warnings);
    const urlTemplate = address.trim().replace(/\/+$/, '') + operation.path;
    let url = urlTemplate;
    const parsedUrl = URL.canParse(url) ? new URL(url) : null;
    if (!/^https?:\/\//i.test(address.trim()) || !parsedUrl || parsedUrl.username || parsedUrl.password || parsedUrl.hash || address.includes('?')) {
        throw Error('请填写完整的 HTTP 或 HTTPS 服务地址，可包含基础路径。');
    }
    if ([...parsedUrl.searchParams.keys()].some(key => credential.test(key))) {
        throw Error('请求地址中包含认证参数，请改用来源认证。');
    }
    const http: HttpConfig = { method, url, headers: [], queryParams: [], bodyType: 'none' };
    const parameters: ModelParameter[] = [], names = new Set<string>();
    const requestParameters = new Map<string, ApiRequestParameter>();
    const declare = (location: ApiRequestParameter['location'], name: string, schema: Entry, required: boolean, description: string) => {
        if (['__proto__', 'constructor', 'prototype'].includes(name)) return;
        const sensitive = credential.test(name), value = schema.default;
        const parameter: ApiRequestParameter = {
            location, name, required, description, sensitive,
            type: schema.format === 'binary' || kind(schema) === 'file' ? 'FILE' : parameterType(schema),
            ...(!sensitive && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') ? { defaultValue: value } : {}),
        };
        requestParameters.set(apiRequestParameterKey(parameter), parameter);
    };
    const register = (name: string, schema: Entry, required: boolean, description: string, value: unknown) => {
        const key = parameterName(name, names);
        parameters.push({ name: key, type: parameterType(schema), required, description,
            ...(value !== undefined ? { defaultValue: value } : {}) });
        return parameterReference(key);
    };
    const input = new Map<string, Entry>();
    for (const raw of [...asList(pathItem.parameters), ...asList(definition.parameters)]) {
        const field = resolve(raw), location = str(field.in), name = str(field.name);
        if (location && name) input.set(location + ':' + name, field);
    }
    const form: HttpPair[] = [];
    const addScalar = (location: string, name: string, schema: Entry, required: boolean, description: string, value: unknown) => {
        if (location === 'path') {
            if (!url.includes('{' + name + '}')) return;
            declare('path', name, schema, true, description);
            const ref = register(name, schema, true, description, value);
            url = url.split('{' + name + '}').join(ref);
        } else if (location === 'cookie') {
            declare('cookie', name, schema, required, description);
            warnings.add('Cookie 参数请在接口认证配置中检查。');
        } else if (location === 'header' || location === 'query' || location === 'formData') {
            declare(location === 'formData' ? 'form' : location, name, schema, required, description);
            const target = location === 'header' ? http.headers! : location === 'query' ? http.queryParams! : form;
            if (credential.test(name)) {
                if (location !== 'formData' && !/^(cookie|set-cookie|proxy-authorization)$/i.test(name)) {
                    target.push({ key: name, value: name.toLowerCase() === 'authorization' ? 'Bearer {{auth.apiKey}}' : '{{auth.apiKey}}', enabled: true, secret: true });
                    warnings.add('请在当前 API 数据源中配置接口所需的认证。');
                } else warnings.add('敏感参数需通过来源认证或手动配置。');
                return;
            }
            if (['array', 'object', 'file'].includes(kind(schema)) || schema.format === 'binary') {
                warnings.add('参数「' + name + '」的序列化或文件上传需要手动配置。');
                return;
            }
            target.push({ key: name, value: register(name, schema, required, description, value), enabled: true, ...(!required ? { omitEmpty: true } : {}) });
        }
    };
    let legacyBody: Entry | undefined;
    for (const field of input.values()) {
        const name = str(field.name), location = str(field.in), schema = schemaOf(field.schema ?? field);
        if (location === 'body') { legacyBody = field; continue; }
        const value = credential.test(name) ? undefined : schema.default ?? field.example ?? schema.example;
        addScalar(location, name, schema, field.required === true, str(field.description), value);
    }
    for (const match of operation.path.matchAll(/(?<!\{)\{([^{}]+)\}(?!\})/g)) {
        addScalar('path', match[1], {}, true, '', undefined);
    }
    http.url = url;

    const request = resolve(definition.requestBody);
    const content = asEntry(request.content);
    const json = jsonMedia(content);
    const formMedia = content['application/x-www-form-urlencoded'] || content['multipart/form-data'];
    if (json || legacyBody && asList(definition.consumes ?? root.consumes).every(item => item === 'application/json')) {
        const media = asEntry(json?.[1]), body = schemaOf(media.schema ?? legacyBody?.schema);
        const value = mediaExample(media, body, resolve);
        const required = (legacyBody ?? request).required === true;
        declare('body', str(legacyBody?.name) || 'JSON', { ...body, type: kind(body, value ?? {}) },
            required, str((legacyBody ?? request).description));
        const properties = asEntry(body.properties);
        const requiredFields = asList(body.required);
        if (Object.keys(properties).length) {
            for (const [name, raw] of Object.entries(properties)) {
                const property = schemaOf(raw);
                if (property.readOnly !== true) declare('json', name, property, requiredFields.includes(name), str(property.description));
            }
        } else {
            for (const [name, sample] of Object.entries(asEntry(value)))
                declare('json', name, { type: kind({}, sample) }, false, '');
        }
        http.bodyType = 'json';
        http.bodyText = register(str(legacyBody?.name) || 'body', { ...body, type: kind(body, value ?? {}) }, required, str((legacyBody ?? request).description), value);
        if (json && json[0] !== 'application/json') http.headers!.push({ key: 'Content-Type', value: json[0], enabled: true });
    } else if (formMedia) {
        const body = schemaOf(asEntry(formMedia).schema);
        const required = asList(body.required);
        for (const [name, raw] of Object.entries(asEntry(body.properties))) {
            const property = schemaOf(raw);
            addScalar('formData', name, property, required.includes(name), str(property.description), property.default ?? property.example);
        }
    } else if (legacyBody || Object.keys(content).length) {
        warnings.add('文档中的请求体媒体类型需要手动配置。');
    }
    if (http.bodyType !== 'json' && (formMedia || form.length || [...requestParameters.values()].some(parameter => parameter.location === 'form'))) {
        http.bodyType = content['multipart/form-data'] || asList(definition.consumes ?? root.consumes).includes('multipart/form-data') ? 'multipart' : 'form-urlencoded';
        http.bodyParams = form;
    }
    importSecurity(root, definition, http, resolve, warnings);
    for (const [location, pairs] of [['header', http.headers], ['query', http.queryParams]] as const) {
        for (const pair of pairs || []) {
            const key = apiRequestParameterKey({ location, name: pair.key });
            if (pair.secret && !requestParameters.has(key)) {
                requestParameters.set(key, { location, name: pair.key, type: 'STRING', required: false, description: '', sensitive: true });
            }
        }
    }

    const responses = asEntry(definition.responses);
    const codes = Object.keys(responses).filter(code => /^2/.test(code)).sort();
    const main = responses['200'] ?? responses[codes[0]] ?? responses.default;
    const response = resolve(main);
    const media = asEntry(jsonMedia(asEntry(response.content))?.[1]);
    const schema = schemaOf(media.schema ?? response.schema);
    const example = mediaExample(media, schema, resolve) ?? jsonMedia(asEntry(response.examples))?.[1];
    const hint = str(definition['x-response-path']).replace(/^\$\.?/, '').replace(/\[\]/g, '');
    const locations = responseLocations(schema, example, root, warnings, hint);
    const arrays = [...locations].filter(([path, value]) => path && value.array);
    const preferred = arrays.filter(([path]) => /(?:^|\.)(data|items|rows|records|list|results)$/i.test(path));
    const responsePath = selectedPath ?? (hint || (locations.get('')?.array ? '' : preferred.length === 1
        ? preferred[0][0] : arrays.length === 1 ? arrays[0][0] : ''));
    const chosen = locations.get(responsePath);
    if (hint && !chosen) warnings.add('文档指定的响应路径未在样例或响应结构中找到，请测试接口确认。');
    if (selectedPath === undefined && !hint && arrays.length > 1 && !responsePath) warnings.add('返回值有多个集合，请选择需要建模的响应路径。');
    http.responsePath = responsePath;
    const fields = chosen ? responseFields(chosen.schema, chosen.example, root, warnings) : [];
    if (!fields.length) warnings.add('文档未声明对应的响应字段，可在测试接口后读取。');
    return { http, urlTemplate, requestParameters: [...requestParameters.values()], parameters, fields, sample: example,
        paths: [...new Set([...locations.keys(), responsePath])], warnings: [...warnings] };
}

function importSecurity(root: Entry, definition: Entry, http: HttpConfig, resolve: (value: unknown) => Entry, warnings: Set<string>) {
    const requirements = asList(definition.security ?? root.security).map(asEntry);
    const security = asEntry(root.securityDefinitions ?? asEntry(root.components).securitySchemes);
    if (!requirements.length || requirements.some(requirement => !Object.keys(requirement).length)) return;
    if (requirements.length !== 1 || Object.keys(requirements[0]).length !== 1) {
        warnings.add('文档包含组合认证，请在来源中选择实际使用的认证方式。');
        return;
    }
    const scheme = resolve(security[Object.keys(requirements[0])[0]]);
    const bearer = scheme.type === 'http' && str(scheme.scheme).toLowerCase() === 'bearer';
    const name = bearer ? 'Authorization' : str(scheme.name);
    const place = bearer ? 'header' : str(scheme.in);
    if (!name || (!bearer && scheme.type !== 'apiKey') || !['header', 'query'].includes(place)) {
        warnings.add('文档声明的认证方式需要在 API 数据源中配置。');
        return;
    }
    const pairs = place === 'header' ? http.headers! : http.queryParams!;
    const auth = { key: name, value: bearer ? 'Bearer {{auth.apiKey}}' : '{{auth.apiKey}}', enabled: true, secret: true };
    const index = pairs.findIndex(item => item.key.toLowerCase() === name.toLowerCase());
    if (index < 0) pairs.push(auth);
    else pairs[index] = auth;
    warnings.add('请在当前 API 数据源中配置接口所需的认证。');
}
