import { W3D_ACTION_PROTOCOL_VERSION, W3D_AI_PROTOCOL_VERSION, normalizeAIActions } from './index.js';

/**
 * 读取后端单行 JSON data 帧，兼容网络分片和末尾无换行。
 * @param {ReadableStream<Uint8Array>} body
 * @param {(content: string, fullMessage: string) => void} [onMessage]
 * @param {(actions: unknown[], summary: string, confirmation: boolean) => void} [onAction]
 * @param {AbortSignal} [signal]
 * @param {boolean} [chat]
 */
async function readStream(body, onMessage, onAction, signal, chat = false) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let message = '';
    let actions = [];
    let requireConfirmation = false;
    let protocolVersion = W3D_AI_PROTOCOL_VERSION;
    let actionProtocolVersion = W3D_ACTION_PROTOCOL_VERSION;
    let completed = false;
    const cancel = () => { void reader.cancel(signal?.reason).catch(() => {}); };
    const consume = (line) => {
        signal?.throwIfAborted();
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        let parsed;
        try { parsed = JSON.parse(data); } catch { return; }
        if (chat && parsed?.error) throw new Error(parsed.error);
        if ((chat || parsed?.type === 'message') && typeof parsed?.content === 'string') {
            message += parsed.content;
            onMessage?.(parsed.content, message);
        } else if (!chat && parsed?.type === 'done' && Array.isArray(parsed.actions)) {
            if (typeof parsed.message === 'string') {
                message = parsed.message;
                onMessage?.('', message);
            }
            actions = normalizeAIActions(parsed.actions);
            requireConfirmation = parsed.requireConfirmation === true;
            protocolVersion = typeof parsed.protocolVersion === 'string' && parsed.protocolVersion.trim()
                ? parsed.protocolVersion
                : W3D_AI_PROTOCOL_VERSION;
            actionProtocolVersion = typeof parsed.actionProtocolVersion === 'string' && parsed.actionProtocolVersion.trim()
                ? parsed.actionProtocolVersion
                : W3D_ACTION_PROTOCOL_VERSION;
            onAction?.(actions, parsed.actionSummary || '', requireConfirmation);
        } else if (parsed?.type === 'error') {
            throw new Error(parsed.content || 'AI stream error');
        }
    };
    signal?.addEventListener('abort', cancel, { once: true });
    try {
        signal?.throwIfAborted();
        for (;;) {
            const { done, value } = await reader.read();
            signal?.throwIfAborted();
            buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) consume(line);
            if (done) {
                if (buffer) consume(buffer);
                signal?.throwIfAborted();
                completed = true;
                return { message, actions, requireConfirmation, protocolVersion, actionProtocolVersion };
            }
        }
    } finally {
        signal?.removeEventListener('abort', cancel);
        // 清理失败不覆盖服务器、取消或消费者回调的原始错误。
        if (!completed) await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}

/** @type {(body: ReadableStream<Uint8Array>, onMessage?: (content: string, fullMessage: string) => void, onAction?: (actions: unknown[], summary: string, confirmation: boolean) => void, signal?: AbortSignal) => ReturnType<typeof readStream>} */
export const readAgentStream = (body, onMessage, onAction, signal) => readStream(body, onMessage, onAction, signal);

/** @type {(body: ReadableStream<Uint8Array>, onMessage?: (content: string, fullMessage: string) => void, signal?: AbortSignal) => ReturnType<typeof readStream>} */
export const readChatStream = (body, onMessage, signal) => readStream(body, onMessage, undefined, signal, true);
