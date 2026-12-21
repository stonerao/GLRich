import { extensionRequest, type Connection } from '../../desktop/extensions/api';
import { createChatTransport, type ChatConversation } from '@w3d/agent-react/api/chat';
import { ApiError, readToken, requestData } from '../client';
import { desktopExtensionsAvailable } from '../../desktop/tabs';

const conversations = '/ai/conversations', id = encodeURIComponent;
export type { ChatChoice, ChatConversation, ChatMessage } from '@w3d/agent-react/api/chat';
export const { fetchChatConversations, fetchChatConversation, createChatConversation, deleteChatConversation, streamChatMessage } = createChatTransport({
    request: requestData,
    desktop: desktopExtensionsAvailable,
    error: (message, status, body) => new ApiError(message, status, body),
    stream(path, message, signal) {
        const token = readToken();
        return fetch('/api' + path, {
            method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
            body: JSON.stringify(message), signal
        });
    }
});

const manageChat = <T,>(value: string, action: string, signal: AbortSignal, data = {}) => requestData<T>(conversations + '/' + id(value) + '/desktop-' + action, { method: 'post', data, signal });
export const branchChat = (value: string, signal: AbortSignal, throughMessageId?: string) => manageChat<Pick<ChatConversation, 'id' | 'title'>>(value, 'branch', signal, { throughMessageId });
export const compactChat = (value: string, signal: AbortSignal) => manageChat<{ before: number; after: number }>(value, 'compact', signal);
export const archiveChat = (value: string, archived: boolean, signal: AbortSignal) => manageChat<{ id: string; archived: boolean }>(value, 'archive', signal, { archived });

export async function useExtension(extensionId: string, conversationId: string, signal: AbortSignal) {
    const path = '/' + encodeURIComponent(extensionId);
    if (extensionId !== 'builtin-computer') {
        const entries = await extensionRequest<Connection[]>(path + '/test', 'POST', {}, signal);
        const entry = entries.find(item => item.id === extensionId);
        if (!entry?.connected || entry.error) throw Error(entry?.error || '扩展连接不可用');
    }
    await extensionRequest(path + '/use', 'POST', { conversationId }, signal);
}
