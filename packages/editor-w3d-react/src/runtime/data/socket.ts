import type { Config } from '../../core/index.js';
import { sourceTimeout, sourceUrl, type SourceContext } from './request.js';

export type SourceStatus = 'source-loading' | 'source-waiting' | 'source-error' | 'ready';
export interface SourceSample { status: SourceStatus; payload: unknown; error: string }
export const parseSourceMessage = (value: unknown) => { if (typeof value !== 'string') return value; const text = value.trim(); if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) { try { return JSON.parse(text) as unknown; } catch { return value; } } return value; };
export function connectSource(source: Config, context: SourceContext, emit: (sample: SourceSample) => void) {
    let socket: WebSocket | null = null, stopped = false, reconnect: ReturnType<typeof setTimeout> | undefined, timeout: ReturnType<typeof setTimeout> | undefined, heartbeat: ReturnType<typeof setInterval> | undefined;
    const clearTimers = () => { clearTimeout(timeout); clearInterval(heartbeat); timeout = undefined; heartbeat = undefined; };
    const resetSocket = () => { if (socket) { socket.onopen = null; socket.onmessage = null; socket.onerror = null; socket.onclose = null; if (socket.readyState < WebSocket.CLOSING) socket.close(); socket = null; } };
    const schedule = () => { if (!stopped && source.autoReconnect !== false) reconnect = setTimeout(connect, Math.max(1000, Number(source.reconnectPeriod) || 3000)); };
    const error = (message: string) => emit({ status: 'source-error', payload: undefined, error: message });
    function connect() {
        if (stopped) return; clearTimers(); resetSocket(); emit({ status: 'source-loading', payload: undefined, error: '' });
        try {
            const url = sourceUrl(source, context); if (!url) throw new Error('WebSocket 地址不能为空');
            const current = source.socketProtocol ? new WebSocket(url, [String(source.socketProtocol)]) : new WebSocket(url); socket = current;
            timeout = setTimeout(() => { error('WebSocket 连接或首条消息超时'); clearTimers(); resetSocket(); schedule(); }, sourceTimeout(source, context.global));
            current.onopen = () => {
                if (!source.socketWaitForMessage) { clearTimeout(timeout); timeout = undefined; }
                emit({ status: 'source-waiting', payload: undefined, error: '' });
                if (source.socketMessage) current.send(String(source.socketMessage));
                if (source.heartbeatEnabled === true && source.heartbeatMessage) heartbeat = setInterval(() => { if (current.readyState === WebSocket.OPEN) current.send(String(source.heartbeatMessage)); }, Math.max(1000, Number(source.heartbeatInterval) || 30000));
            };
            current.onmessage = event => { clearTimeout(timeout); timeout = undefined; emit({ status: 'ready', payload: parseSourceMessage(event.data), error: '' }); };
            current.onerror = () => error('WebSocket 连接失败');
            current.onclose = () => { clearTimers(); resetSocket(); if (!stopped) { error('WebSocket 已断开'); schedule(); } };
        } catch (reason) { error(reason instanceof Error ? reason.message : 'WebSocket 连接失败'); schedule(); }
    }
    connect();
    return () => { stopped = true; clearTimeout(reconnect); reconnect = undefined; clearTimers(); resetSocket(); };
}
