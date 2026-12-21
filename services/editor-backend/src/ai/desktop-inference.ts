import { adapterFor, contextPromptTokens, type ProtocolRequest } from '../agent/harness/provider/protocol';

interface DesktopConnection {
    protocol: 'openai' | 'anthropic';
    model: string;
    baseUrl: string;
    apiKey: string;
    timeoutMs: number;
    maxTokens?: number;
}

// 本机个人连接与站点中继共用协议适配器。调用方始终持有自己的凭据。
export async function desktopInference(
    config: DesktopConnection,
    input: Omit<ProtocolRequest, 'model'>,
    signal: AbortSignal,
    send = fetch,
) {
    const adapter = adapterFor(config.protocol);
    const http = adapter.buildHttpRequest({ maxTokens: config.maxTokens ?? 8192, ...input, model: config.model }, config);
    if (!config.apiKey) {
        delete http.headers.Authorization;
        delete http.headers['x-api-key'];
    }
    const response = await send(http.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(config.timeoutMs)]),
        headers: http.headers, body: JSON.stringify(http.body),
    });
    if (!response.ok) {
        await response.body?.cancel();
        throw new Error('模型服务返回 HTTP ' + response.status);
    }
    const json = await response.json();
    const { turn, usage } = adapter.parseResponse(json);
    const message = config.protocol === 'anthropic'
        ? { role: json.role, content: json.content }
        : json.choices?.[0]?.message;
    if (message?.role !== 'assistant' || !turn.finishReason) throw new Error('模型响应缺少消息或结束原因');
    return { message, turn, finish_reason: turn.finishReason, promptTokens: contextPromptTokens(config.protocol, usage) };
}
