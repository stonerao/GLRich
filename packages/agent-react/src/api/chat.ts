import { readChatStream } from '@w3d/contracts/streams';
import type { DataRecord } from '@w3d/screen-core';

export interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; failed?: boolean; promptTokens?: number }
export interface ChatConversation { id: string; title: string; archived?: boolean; projectId?: string | null; metadata?: { projectId?: string } | null; updatedAt: string; messages?: ChatMessage[] }
export interface ChatChoice { extensionId?: string | null; skillId?: string; modelId?: string }
export interface ChatReceipt { userId: string; assistantId: string; promptTokens?: number }

export interface ChatTransport {
    fetchChatConversations(signal: AbortSignal): Promise<ChatConversation[]>;
    fetchChatConversation(value: string, signal: AbortSignal): Promise<ChatConversation>;
    createChatConversation(title: string, projectId: string | undefined, signal: AbortSignal): Promise<ChatConversation>;
    deleteChatConversation(value: string, signal: AbortSignal): Promise<void>;
    streamChatMessage(value: string, content: string, context: DataRecord, signal: AbortSignal, onMessage: (content: string) => void, projectId?: string, desktopChoice?: ChatChoice): Promise<ChatReceipt | void>;
    archiveChat?(value: string, archived: boolean, signal: AbortSignal): Promise<{ id: string; archived: boolean }>;
    useExtension?(id: string, conversationId: string, signal: AbortSignal): Promise<void>;
}

interface ChatHost {
    request: <T>(path: string, config: { method?: 'post' | 'delete'; data?: unknown; signal: AbortSignal }) => Promise<T>;
    stream: (path: string, message: DataRecord, signal: AbortSignal) => Promise<Response>;
    error: (message: string, status: number, body: DataRecord) => Error;
    desktop?: () => boolean;
}

export function createChatTransport(host: ChatHost): ChatTransport {
    const conversations = '/ai/conversations', path = (value: string) => conversations + '/' + encodeURIComponent(value);
    return {
        fetchChatConversations: signal => host.request(conversations, { signal }),
        fetchChatConversation: (value, signal) => host.request(path(value), { signal }),
        createChatConversation: (title, projectId, signal) => host.request(conversations, {
            method: 'post', data: { title, ...(projectId ? { projectId } : {}) }, signal
        }),
        deleteChatConversation: (value, signal) => host.request(path(value), { method: 'delete', signal }),
        async streamChatMessage(value, content, context, signal, onMessage, projectId, desktopChoice) {
            const message = { content, context, ...(host.desktop?.() ? { desktopProjectId: projectId ?? null, desktopChoice } : {}) };
            const response = await host.stream(path(value) + '/messages/stream', message, signal);
            if (!response.ok) {
                const body = await response.json().catch(() => ({})) as { message?: string };
                throw host.error(body.message || 'AI 对话请求失败（' + response.status + '）', response.status, body);
            }
            if (!response.body) throw new Error('AI 服务未返回流式响应体');
            await readChatStream(response.body, (_chunk, message) => onMessage(message), signal);
            const userId = response.headers.get('X-GLRich-User-Message-Id'), assistantId = response.headers.get('X-GLRich-Assistant-Message-Id');
            if (userId && assistantId) {
                const tokens = response.headers.get('X-GLRich-Prompt-Tokens');
                return { userId, assistantId, promptTokens: tokens ? Number(tokens) : undefined };
            }
        }
    };
}
