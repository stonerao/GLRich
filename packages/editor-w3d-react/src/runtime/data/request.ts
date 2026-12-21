import { asRecord, type Config } from '../../core/index.js';
import { alarmValueText } from '../alarms/values.js';
import type { RuntimeRequestLogInput } from '../diagnostics.js';

export interface DataAccessRequest { accessCode: string; accessId?: string; params: Config; signal: AbortSignal }
export interface DataSourceOptions { executeDataAccess?: (request: DataAccessRequest) => Promise<unknown>; fetchDataAccess?: (signal: AbortSignal) => Promise<unknown>; requestLog?: (entry: RuntimeRequestLogInput) => void }
export interface SourceContext { global: Config; apiBaseUrl?: string; variables: Config; options: DataSourceOptions }
export interface SourceRequestPreview { mode: string; transport: string; method: string; url: string; params: Config[]; headers: Record<string, string>; bodyText: string; timeoutMs: number; note: string }
export const sourcePairs = (value: unknown) => (Array.isArray(value) ? value.map(asRecord) : []).filter(item => item.key);
export const sourceTemplate = (value: unknown, variables: Config) => String(value ?? '').replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_match, name: string) => alarmValueText(variables[name]));
export function sourcePairValue(pair: Config, variables: Config): string {
    const name = String(pair.variableName || '');
    if (pair.valueSource === 'local') return alarmValueText(variables[name]);
    if (pair.valueSource === 'localStorage') { try { return localStorage.getItem(name) ?? ''; } catch { return ''; } }
    if (pair.valueSource === 'cookie') { const entry = document.cookie.split(';').map(item => item.trim()).find(item => item.startsWith(name + '=')); return entry ? decodeURIComponent(entry.slice(name.length + 1)) : ''; }
    return sourceTemplate(pair.value, variables);
}
export function sourceUrl(source: Config, context: SourceContext): string {
    const mode = source.mode || 'http', raw = String(source.url || '').trim(), global = context.global;
    const apiBase = String(context.apiBaseUrl || '').trim(), service = mode === 'websocket' ? String(global.websocketUrl || '').trim() : mode === 'mqtt' ? String(global.mqttUrl || '').trim() : String(global.baseUrl || '').trim() || apiBase;
    let url = raw;
    if (raw.startsWith('/__sources/')) {
        const local = new URL(raw, window.location.origin);
        if (mode === 'websocket' || mode === 'mqtt') local.protocol = local.protocol === 'https:' ? 'wss:' : 'ws:';
        url = local.href;
    } else if (!raw) url = source.useGlobalUrl === false ? '' : service;
    else if (!/^https?:\/\//i.test(raw) && !/^wss?:\/\//i.test(raw)) {
        const base = source.useGlobalUrl === false ? apiBase : service;
        if (base) url = base.replace(/\/+$/, '') + '/' + raw.replace(/^\/+/, '');
    }
    const query = new URLSearchParams();
    for (const pair of sourcePairs(source.params)) query.append(String(pair.key), sourcePairValue(pair, context.variables));
    return url + (query.size ? (url.includes('?') ? '&' : '?') + query.toString() : '');
}
export const sourceTimeout = (source: Config, global: Config) => { const seconds = Number(source.timeout ?? global.timeout ?? 30); return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 30000; };
export function sourceBody(source: Config, headers: Headers, variables: Config): BodyInit | null {
    const type = String(source.bodyType || 'none');
    if (type === 'none') return null;
    if (type === 'form-data') { const body = new FormData(); for (const pair of sourcePairs(source.bodyParams)) body.append(String(pair.key), sourcePairValue(pair, variables)); return body; }
    if (type === 'x-www-form-urlencoded') { const body = new URLSearchParams(); for (const pair of sourcePairs(source.bodyParams)) body.append(String(pair.key), sourcePairValue(pair, variables)); if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8'); return body.toString(); }
    const body = sourceTemplate(source.body, variables);
    if (!body) return null;
    if (!headers.has('Content-Type')) headers.set('Content-Type', type === 'xml' ? 'application/xml;charset=UTF-8' : 'application/json;charset=UTF-8');
    return body;
}
async function defaultDataAccess(request: DataAccessRequest): Promise<unknown> {
    const response = await fetch('/w3d-api/data-access/execute', { method: 'POST', signal: request.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessCode: request.accessCode, accessId: request.accessId, params: request.params }) });
    const body = await response.json(), envelope = asRecord(body);
    if (!response.ok || envelope.success === false || typeof envelope.code === 'number' && ![0, 200].includes(envelope.code)) throw new Error(String(envelope.message || '数据接入请求失败'));
    return typeof envelope.code === 'number' || typeof envelope.success === 'boolean' ? envelope.data : body;
}
function prepareSourceRequest(source: Config, context: SourceContext) {
    const params = sourcePairs(source.params).map(pair => ({ key: String(pair.key), value: sourcePairValue(pair, context.variables), valueSource: String(pair.valueSource || 'input'), variableName: String(pair.variableName || '') })), accessCode = String(source.accessCode || '').trim();
    if (source.mode === 'data-access') {
        if (!accessCode) throw new Error('数据接入编码不能为空');
        const values = Object.fromEntries(params.map(pair => [pair.key, pair.value]));
        const accessId = typeof source.accessId === 'string' && source.accessId ? source.accessId : undefined;
        return { accessCode, accessId, values, params, url: '/w3d-api/data-access/execute', method: 'POST', headers: new Headers({ 'Content-Type': 'application/json' }), body: JSON.stringify({ accessCode, accessId, params: values }) as BodyInit | null };
    }
    const headers = new Headers();
    for (const pair of sourcePairs(context.global.headers)) headers.set(String(pair.key), alarmValueText(pair.value));
    for (const pair of sourcePairs(source.headers)) headers.set(String(pair.key), sourcePairValue(pair, context.variables));
    const method = String(source.method || 'GET'), body = method === 'POST' ? sourceBody(source, headers, context.variables) : null;
    return { accessCode, accessId: undefined, values: {}, params, url: sourceUrl(source, context), method, headers, body };
}
function describePreparedRequest(source: Config, context: SourceContext, request: ReturnType<typeof prepareSourceRequest>): SourceRequestPreview {
    const delegated = source.mode === 'data-access' && Boolean(context.options.executeDataAccess), form = request.body instanceof FormData;
    return { mode: String(source.mode || 'http'), transport: delegated ? 'host' : 'http', method: delegated ? 'HOST' : request.method, url: delegated ? '宿主数据接入委托' : request.url, params: request.params, headers: delegated ? {} : Object.fromEntries(request.headers.entries()), bodyText: form ? JSON.stringify([...request.body as FormData].map(([key, value]) => ({ key, value: String(value) })), null, 2) : request.body?.toString() || '', timeoutMs: sourceTimeout(source, context.global), note: delegated ? '宿主接收接入编码与参数，实际地址和鉴权由宿主提供。' : form ? 'FormData 字段按实际顺序列出；请求边界与 Content-Type 由浏览器生成。' : '' };
}
export function sourceRequestPreview(source: Config, context: SourceContext): SourceRequestPreview {
    const mode = String(source.mode || 'http'), base = { mode, method: '', params: [], headers: {}, timeoutMs: sourceTimeout(source, context.global) };
    if (mode === 'local') return { ...base, transport: 'local', url: String(source.localFileName || '本地内容'), bodyText: String(source.localDataContent || ''), note: '本地' + String(source.localDataFormat || 'json') + '内容，不发送网络请求。' };
    if (mode === 'websocket') return { ...base, transport: 'websocket', method: 'WebSocket', url: sourceUrl(source, context), params: sourcePairs(source.params).map(pair => ({ key: String(pair.key), value: sourcePairValue(pair, context.variables) })), bodyText: String(source.socketMessage || ''), note: '子协议：' + String(source.socketProtocol || '未配置') + '；连接打开后发送订阅内容。浏览器 WebSocket 不支持自定义请求头。' };
    if (mode === 'mqtt') return { ...base, transport: 'mqtt', method: 'SUBSCRIBE', url: sourceUrl(source, context), bodyText: JSON.stringify({ topic: source.mqttTopic || '', qos: Number(source.mqttQos || 0), clientId: source.mqttClientId || '自动生成', username: source.mqttUsername || '', clean: source.mqttClean !== false, waitForMessage: source.mqttWaitForMessage === true }, null, 2), note: '通过 WebSocket 接入 Broker，订阅后持续接收消息。' };
    if (mode !== 'http' && mode !== 'data-access') return { ...base, transport: 'unsupported', url: String(source.url || ''), bodyText: '', note: mode + ' 传输尚未接入，配置已保留。' };
    return describePreparedRequest(source, context, prepareSourceRequest(source, context));
}
export interface SourceResult { data: unknown; fullData?: unknown }
export async function requestSourceResult(source: Config, context: SourceContext, signal: AbortSignal, onRequest?: (request: SourceRequestPreview) => void): Promise<SourceResult> {
    const request = prepareSourceRequest(source, context); onRequest?.(describePreparedRequest(source, context, request));
    const started = Date.now(), mode = String(source.mode || 'http');
    const log = (status: RuntimeRequestLogInput['status'], summary: unknown) => {
        try {
            context.options.requestLog?.({ mode, target: mode === 'data-access' ? request.accessCode : request.url,
                method: mode === 'data-access' && context.options.executeDataAccess ? 'HOST' : request.method,
                status, durationMs: Math.max(0, Date.now() - started), summary: alarmValueText(summary) });
        } catch {
            // 诊断订阅失败不能改变真实请求的结果与异常。
            return;
        }
    };
    try {
        let result: SourceResult;
        if (source.mode === 'data-access') {
            const payload = await (context.options.executeDataAccess || defaultDataAccess)({ accessCode: request.accessCode, accessId: request.accessId, params: request.values, signal }), row = asRecord(payload);
            const data = Object.hasOwn(row, 'data') && row.data !== undefined ? row.data : row.rawData !== undefined ? row.rawData : payload;
            result = { data, fullData: { ...row, data, rawData: row.rawData, total: row.total, debug: row.debug } };
        } else {
            const response = await fetch(request.url, { method: request.method, headers: request.headers, body: request.body, signal });
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            result = { data: await (String(response.headers.get('content-type') || '').toLowerCase().includes('application/json') ? response.json() : response.text()) };
        }
        log('success', result.data);
        return result;
    } catch (reason) {
        log(signal.aborted ? 'cancelled' : 'error', reason instanceof Error ? reason.message : String(reason));
        throw reason;
    }
}
export async function requestSource(source: Config, context: SourceContext, signal: AbortSignal): Promise<unknown> { return (await requestSourceResult(source, context, signal)).data; }
