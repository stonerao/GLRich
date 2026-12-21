import axios, { type AxiosRequestConfig } from 'axios';
import {
    findComponentById,
    inputValueKey,
    projectDataSources,
    readInputValue,
    record,
    type DataRecord,
    type ScreenComponent,
    type ScreenDocument
} from '@w3d/screen-core';
import { interpolateTemplate, type ResolveContext } from '@w3d/variables';
import { requestEnvelope, readToken } from '../../../api/client';
import type { AssetIdentity } from '../../../api/assets/access';
import type { AccessParameter } from '../../../api/data-access';
import { resolveAccessParameters } from '../../../api/data-access-parameters';
import { fixedAccessBinding } from './access/fixed';
import { modelDataset, modelRequest } from './model';
import { analysisModelRequest } from './model/analysis-fields';
import { MODEL_COMPLETE_RESULT_LIMIT } from './model/limits';
import type { DataRequestPlan, DataResponse } from './runtime';
import { componentVariableProjection } from '../variables/bindings';
import { httpDefaults } from './http-defaults';
import { declaredRequestParameters } from './parameters/declared';
import { assertRequiredParameters, effectiveParameters, populateRequestPath } from './parameters/runtime';

export const requestSourceOptions = [
    { value: '0', label: '静态数据' },
    { value: '1', label: 'HTTP 接口' },
    { value: '2', label: '公共接口' },
    { value: '5', label: '项目接口' },
    { value: '4', label: '数据集' }
];
export const dataIdentityChanged = '登录身份已变化，请切回原账号或重新打开页面';
export function sourceMode(request: unknown) {
    return Number(record(request).requestDataType ?? 0);
}
function withAccessBlueprint(leaf: DataRecord, override: unknown): DataRecord {
    if (sourceMode(leaf) !== 4 || override === undefined) return leaf;
    return { ...leaf, dataAccessConfig: { ...record(leaf.dataAccessConfig), blueprintOutput: override } };
}
export function resolvePondRequest(request: DataRecord, global: DataRecord): DataRecord {
    if (sourceMode(request) === 5) {
        const source = projectDataSources(global).find(item => item.id === request.projectDataSourceId);
        if (!source) throw Error('所选项目接口不存在，请重新选择');
        return withAccessBlueprint(source.request, request.accessBlueprintOutput);
    }
    if (sourceMode(request) !== 2) return request;
    const pond = (Array.isArray(global.requestDataPond) ? global.requestDataPond : [])
        .map(record)
        .find((item) => item.dataPondId === request.requestDataPondId);
    if (!pond) throw Error('所选公共接口不存在，请重新选择');
    const leaf = record(pond.dataPondRequestConfig);
    const mode = sourceMode(leaf);
    // 旧公共接口用 POND 标记自身类型，未指定下一层引用时仍是 HTTP 配置。
    if (mode === 2 && leaf.requestDataPondId) throw Error('公共接口不能循环引用公共接口');
    return withAccessBlueprint({ ...leaf, requestDataType: mode === 2 ? 1 : mode || 1 }, request.accessBlueprintOutput);
}
export function pollingInterval(request: DataRecord, global: DataRecord) {
    if (sourceMode(request) === 5) request = resolvePondRequest(request, global);
    if (sourceMode(request) === 2 && (request.requestInterval === undefined || request.requestInterval === null)) request = resolvePondRequest(request, global);
    const own = request.requestInterval !== undefined && request.requestInterval !== null;
    const value = Number(own ? request.requestInterval : global.requestInterval),
        unit = String((own ? request.requestIntervalUnit : global.requestIntervalUnit) || 'second');
    return value > 0 && Number.isFinite(value)
        ? value * ({ second: 1000, minute: 60000, hour: 3600000, day: 86400000 }[unit] || 1000)
        : 0;
}
export function translateRequestValue(value: unknown, context: ResolveContext): unknown {
    if (typeof value === 'string') {
        const translated = interpolateTemplate(value, context);
        return translated.startsWith('javascript:')
            ? new Function(translated.slice('javascript:'.length))()
            : translated;
    }
    if (Array.isArray(value)) return value.map((item) => translateRequestValue(item, context));
    if (value && typeof value === 'object')
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, translateRequestValue(item, context)])
        );
    return value;
}
interface RequestEnvironment {
    document: ScreenDocument;
    context: ResolveContext;
    location: URL;
    storage: (key: string) => string | null;
    cookies: Record<string, string>;
    identity?: AssetIdentity;
    ownerToken?: string | null;
    outputs?: DataRecord;
    apiBaseUrl?: string;
    keepLastResult?: boolean;
}
function optionLabel(rows: unknown[], value: unknown): unknown {
    const key = (row: DataRecord) => String(row.value ?? row.id ?? row.key);
    if (!Array.isArray(value)) {
        const found = rows.map(record).find(item => key(item) === String(value));
        return found?.label ?? found?.name;
    }
    const labels = new Map<string, unknown>();
    for (const row of rows) { const item = record(row), id = key(item); if (!labels.has(id)) labels.set(id, item.label ?? item.name); }
    const resolve = (item: unknown): unknown => Array.isArray(item) ? item.map(resolve).filter(label => label !== undefined && label !== null && label !== '').join(',') : labels.get(String(item));
    return resolve(value);
}
function selectedValue(component: ScreenComponent | undefined, raw: unknown, field: string) {
    const option = record(component?.option),
        dataset = raw === undefined ? option.dataset : raw;
    if (field === 'raw') return dataset;
    const value =
        component && inputValueKey(component)
            ? readInputValue(component)
            : (option.selectValue ?? option.currentValue ?? option.selectedValue ?? option.value ?? dataset);
    if (field !== 'label') return value;
    if (option.selectedLabel !== undefined && option.selectedLabel !== null && option.selectedLabel !== '')
        return option.selectedLabel;
    const data = record(dataset), rows = Array.isArray(dataset) ? dataset : [data.source, data.rows, data.list, data.records].find(Array.isArray) || [];
    return optionLabel(rows, value) ?? option.label ?? value;
}
export function dataAccessParameters(config: DataRecord, environment: RequestEnvironment) {
    if (fixedAccessBinding(config)) return { ...record(config.parameters) };
    const definitions = (Array.isArray(config.inputParams) ? config.inputParams : []) as AccessParameter[];
    const parameters = resolveAccessParameters(definitions, record(config.parameters), {
        ...environment,
        component: (id, field) => {
            const component = findComponentById(environment.document, id);
            return selectedValue(
                component ? componentVariableProjection(component, environment.context) : undefined,
                record(record(environment.outputs)[id]).dataset,
                field
            );
        }
    });
    for (const definition of definitions) {
        const name = String(definition.name || '').trim();
        if (name) parameters[name] = translateRequestValue(parameters[name], environment.context);
    }
    return parameters;
}
const unpack = (body: unknown) =>
    body && typeof body === 'object' && Object.hasOwn(body, 'data') ? record(body).data : body;

export function createDataRequestPlan(
    component: Pick<ScreenComponent, 'id'> & Partial<Pick<ScreenComponent, 'key' | 'chartConfig' | 'option'>> & { request?: unknown },
    environment: RequestEnvironment
): DataRequestPlan | null {
    const original = record(component.request),
        global = record(environment.document.requestGlobalConfig);
    if (sourceMode(original) === 0) return null;
    const request = resolvePondRequest(original, global),
        mode = sourceMode(request),
        interval = pollingInterval(original, global);
    const completeModelResult = mode === 3 && record(request.dataModelConfig).completeResult === true;
    const identity = environment.identity;
    const ownerToken = identity?.shareCode ? null : (environment.ownerToken ?? readToken());
    const assertIdentity = () => {
        if (ownerToken !== null && readToken() !== ownerToken) throw Error(dataIdentityChanged);
    };
    assertIdentity();
    let endpoint = '',
        payload: unknown,
        config: AxiosRequestConfig = {},
        internal = false;
    const fixedAccess = mode === 4 ? fixedAccessBinding(request.dataAccessConfig) : null;
    const componentType = component.key || component.chartConfig?.key, analysisMode = component.option?.analysisMode;
    const tableAnalysis = componentType === 'TablesBasic' && fixedAccess?.analysisTable === true && (analysisMode === 'records' || analysisMode === 'detail');
    const completeAccessResult = fixedAccess?.completeResult === true && (component.option?.comparisonMode === 'period' || tableAnalysis);
    if (mode === 4) {
        const access = record(request.dataAccessConfig),
            accessCode = String(access.accessCode || request.requestDataAccessCode || '').trim();
        if (!accessCode) throw Error('请先选择数据接入');
        endpoint = identity?.shareCode
            ? '/public/share/' + encodeURIComponent(identity.shareCode) + '/data-access/execute'
            : '/data-access/execute';
        payload = { accessCode, ...(fixedAccess ? { accessId: fixedAccess.id } : {}),
            ...(completeAccessResult ? { completeResult: true } : {}),
            ...(access.blueprintOutput !== undefined ? { blueprintOutput: access.blueprintOutput } : {}),
            params: dataAccessParameters(access, environment) };
        config = { method: 'post', data: payload };
        internal = true;
    } else if (mode === 3) {
        const model = modelRequest(analysisModelRequest(record(request.dataModelConfig), component), record(environment.outputs), component.id);
        const { modelId, ...body } = model;
        const prefix = identity?.shareCode ? '/public/share/' + encodeURIComponent(identity.shareCode) : '';
        endpoint = prefix + '/data-query/query/' + encodeURIComponent(String(modelId));
        const pagination = { page: 1, pageSize: MODEL_COMPLETE_RESULT_LIMIT, countTotal: false };
        payload = completeModelResult ? { ...model, pagination } : model;
        config = { method: 'post', data: completeModelResult ? { ...body, pagination } : body };
        internal = true;
    } else if (mode === 1) {
        const url = String(request.requestUrl || '').trim();
        if (!url) throw Error('请填写接口地址');
        const params = record(request.requestParams), declared = declaredRequestParameters(request);
        const defaults = httpDefaults(request, global);
        const translatedUrl = interpolateTemplate(defaults.origin + url, environment.context);
        const translated = declared.length ? populateRequestPath(translatedUrl, declared, record(translateRequestValue(params.Path, environment.context))) : translatedUrl;
        endpoint = translated.includes('${') ? (new Function('return `' + translated + '`')() as string) : translated;
        if (url.startsWith('/__sources/') && !defaults.origin) {
            const route = new URL(endpoint, environment.location.origin);
            if (route.origin !== environment.location.origin || !route.pathname.startsWith(url.split('/').slice(0, 3).join('/') + '/'))
                throw Error('接口请求超出已配置的代理路径');
            endpoint = route.href;
        }
        const body = record(params.Body),
            headers = effectiveParameters({
                ...record(translateRequestValue(defaults.headers, environment.context)),
                ...record(translateRequestValue(params.Header, environment.context))
            }, declared, 'header');
        const query = translateRequestValue(params.Params || {}, environment.context);
        const queryParams = declared.length ? effectiveParameters(record(query), declared, 'query') : query;
        let data: unknown;
        const bodyType = String(request.requestParamsBodyType || 'none');
        if (bodyType === 'json') {
            const value = translateRequestValue(body.json || '', environment.context);
            data = typeof value === 'string' ? (value.trim() ? JSON.parse(value) : declared.length ? undefined : {}) : value;
            if (data !== undefined && !Object.keys(record(params.Header)).some(key => key.toLowerCase() === 'content-type'))
                headers['Content-Type'] = 'application/json;charset=UTF-8';
        } else if (bodyType === 'xml') {
            data = translateRequestValue(body.xml || '', environment.context);
            headers['Content-Type'] = 'application/xml;charset=UTF-8';
        } else if (bodyType === 'form-data' || bodyType === 'x-www-form-urlencoded') {
            const values = effectiveParameters(record(translateRequestValue(body[bodyType], environment.context)), declared, 'form');
            payload = values;
            if (declared.length && !Object.keys(values).length) data = undefined;
            else if (bodyType === 'form-data') {
                const form = new FormData();
                for (const [key, value] of Object.entries(values)) form.set(key, String(value ?? ''));
                data = form;
                for (const key of Object.keys(headers)) if (key.toLowerCase() === 'content-type') delete headers[key];
            } else {
                data = new URLSearchParams(
                    Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value ?? '')]))
                );
                headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
            }
        }
        if (request.requestContentType === 1) {
            data = translateRequestValue(request.requestSQLContent, environment.context);
            payload = data;
            headers['Content-Type'] = 'application/json;charset=UTF-8';
        }
        config = {
            baseURL: environment.apiBaseUrl || '/api',
            method: String(request.requestHttpType || 'get'),
            headers: headers as AxiosRequestConfig['headers'],
            params: queryParams,
            data,
            timeout: 30000
        };
        const resolved = new URL(axios.getUri({ ...config, url: endpoint }), environment.location),
            trusted = new URL(environment.apiBaseUrl || '/api', environment.location);
        if (
            !identity?.shareCode &&
            resolved.origin === trusted.origin &&
            resolved.pathname.startsWith(trusted.pathname.replace(/\/+$/, '') + '/')
        ) {
            const token = readToken();
            if (token && !Object.keys(headers).some((key) => key.toLowerCase() === 'authorization'))
                headers.Authorization = 'Bearer ' + token;
        }
        if (declared.length) assertRequiredParameters(declared, record(queryParams), headers,
            request.requestContentType === 1 ? 'none' : bodyType, record(payload), data);
        payload ??= data instanceof URLSearchParams ? data.toString() : data;
    } else throw Error('未知数据源类型：' + mode);
    let keyPayload = payload, accessSources: DataRecord | undefined;
    if (mode === 4 && !fixedAccess) {
        const access = record(request.dataAccessConfig), params = { ...record(record(payload).params) }, inputs = (Array.isArray(access.inputParams)
            ? (access.inputParams as unknown[])
            : []).map(record);
        for (const item of inputs) {
            const name = String(item.name || '').trim();
            if (name && item.valueSource === 'system') params[name] = { systemKey: item.systemKey };
        }
        // 当前值相同的不同来源或表达式可能在下一次轮询时分叉。
        accessSources = { parameters: record(access.parameters), inputs: inputs.filter(item => String(item.name || '').trim()).map(item => ({
            name: String(item.name).trim(), valueSource: item.valueSource || 'manual', sourceKey: item.sourceKey,
            sourceComponentId: item.sourceComponentId, sourceComponentField: item.sourceComponentField,
            systemKey: item.systemKey, controlType: item.controlType, defaultValue: item.defaultValue
        })) };
        keyPayload = { ...record(payload), params };
    }
    const key = JSON.stringify([
        ...(sourceMode(original) === 5 ? [original.projectDataSourceId] : []),
        mode,
        endpoint,
        keyPayload,
        completeModelResult,
        config.method,
        config.params,
        config.headers,
        environment.apiBaseUrl,
        mode === 3
            ? record(request.dataModelConfig).refreshTimestamp
            : mode === 4
              ? record(request.dataAccessConfig).refreshTimestamp
              : undefined,
        identity?.shareCode,
        identity?.shareToken,
        ...(accessSources ? [accessSources] : [])
    ]);
    return {
        key,
        interval,
        keepLastResult: environment.keepLastResult,
        load: async (signal) => {
            assertIdentity();
            let response: unknown;
            if (internal)
                response = await requestEnvelope(endpoint, {
                    ...config,
                    baseURL: environment.apiBaseUrl || '/api',
                    signal,
                    ...(mode === 4 && !fixedAccess
                        ? {
                              data: {
                                  ...record(payload),
                                  params: dataAccessParameters(record(request.dataAccessConfig), environment)
                              }
                          }
                        : {}),
                    headers: identity?.shareCode
                        ? {
                              Authorization: '',
                              ...(identity.shareToken ? { 'X-Share-Token': identity.shareToken } : {})
                          }
                        : undefined
                });
            else {
                const raw = await axios.request({ ...config, url: endpoint, signal });
                response = raw.data;
                const body = record(response);
                if (body.success === false || (typeof body.code === 'number' && ![0, 200].includes(body.code)))
                    throw Error(String(body.message || '接口返回失败'));
            }
            assertIdentity();
            const data = unpack(response);
            if (completeModelResult) {
                const pagination = record(record(data).pagination);
                if (typeof pagination.hasNext !== 'boolean') throw Error('模型响应未提供完整性信息，无法确认结果是否完整');
                if (pagination.hasNext) throw Error('模型结果超过 ' + MODEL_COMPLETE_RESULT_LIMIT + ' 条，请增加筛选条件或改用分页');
            }
            if (completeAccessResult) {
                const { complete, completeLimit } = record(response);
                if (!Array.isArray(data) || typeof complete !== 'boolean') {
                    throw Error(tableAnalysis ? '数据接入未提供完整性信息，无法显示分析表格' : '数据接入未提供完整性信息，无法计算周期对比');
                }
                if (!complete && typeof completeLimit === 'number') {
                    throw Error('固定表结果超过 ' + completeLimit + ' 行，请缩小来源范围后重试');
                }
                if (!complete) throw Error('数据接入只返回了部分记录，请筛选来源或使用完整结果的数据模型');
            }
            const updatedAt =
                mode === 3
                    ? record(data).updatedAt
                    : mode === 4
                      ? record(record(response).debug).executedAt
                      : undefined;
            return {
                response,
                data: mode === 3 ? modelDataset(data, record(record(request.dataModelConfig).fieldAliasMap), record(record(payload).selectFieldsAlias)) : data,
                ...(typeof updatedAt === 'string' ? { updatedAt } : {})
            } satisfies DataResponse;
        }
    };
}
