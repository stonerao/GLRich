import type { ChatTransport, ChatChoice, ChatConversation, ChatMessage } from '../api/chat';
import type { AgentHost } from '../core/types';

export interface ChatSnapshot { messages: readonly ChatMessage[]; conversations: readonly ChatConversation[]; conversationId: string | null; busy: boolean; listing: boolean; error: string }
export const emptyChatSnapshot: ChatSnapshot = { messages: [], conversations: [], conversationId: null, busy: false, listing: false, error: '' };
export function createChatClient(options: { host: () => AgentHost; ownerKey: string; identity: () => string; api: ChatTransport }) {
    const api = options.api, identity = options.identity(), listeners = new Set<() => void>();
    let state: ChatSnapshot = { ...emptyChatSnapshot }, active: AbortController | null = null, disposed = false;
    const current = () => !disposed && options.identity() === identity && options.host().key === options.ownerKey;
    const check = (signal: AbortSignal) => { signal.throwIfAborted(); if (!current()) throw new Error('当前工作区或登录身份已变化，旧问答已停止'); };
    const publish = (patch: Partial<ChatSnapshot>) => { if (current()) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); } };
    async function operation(work: (signal: AbortSignal) => Promise<void>, listing = false) {
        if (state.busy || state.listing || !current()) return;
        const controller = new AbortController(); active = controller;
        publish({ busy: !listing, listing, error: '' });
        try { await work(controller.signal); check(controller.signal); }
        catch (error) { if (current()) publish({ error: controller.signal.aborted ? '已停止本次问答，已显示的内容保留。' : error instanceof Error ? error.message : '普通问答失败' }); }
        finally { if (active === controller) { active = null; publish({ busy: false, listing: false }); } }
    }
    return {
        ownerKey: options.ownerKey,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        getSnapshot: () => state,
        send: async (input: string, choice?: ChatChoice) => {
            const content = input.trim(); let accepted = false;
            if (!content) return false;
            await operation(async signal => {
                const host = options.host();
                const target = await host.request(content); check(signal);
                const context = host.chatContext?.() ?? { workspace: host.label, actions: target.context?.availableActions };
                let conversationId = state.conversationId;
                if (!conversationId) { const conversation = await api.createChatConversation(content.slice(0, 60), target.projectId, signal); check(signal); conversationId = conversation.id; publish({ conversationId }); }
                if (choice?.extensionId) {
                    if (!api.useExtension) throw Error('当前宿主不支持插件');
                    await api.useExtension(choice.extensionId, conversationId, signal); check(signal);
                }
                const assistant: ChatMessage = { id: crypto.randomUUID(), role: 'assistant', content: '' };
                const user: ChatMessage = { id: crypto.randomUUID(), role: 'user', content };
                publish({ messages: [...state.messages, user, assistant] }); accepted = true;
                const receipt = await api.streamChatMessage(conversationId, content, context, signal, fullMessage => { check(signal); publish({ messages: state.messages.map(message => message.id === assistant.id ? { ...message, content: fullMessage } : message) }); }, target.projectId, choice);
                if (receipt) {
                    check(signal);
                    publish({ messages: state.messages.map(message => {
                        if (message.id === user.id) return { ...message, id: receipt.userId };
                        if (message.id === assistant.id) return { ...message, id: receipt.assistantId, promptTokens: receipt.promptTokens };
                        return message;
                    }) });
                }
            });
            return accepted;
        },
        list: () => operation(async signal => { const conversations = await api.fetchChatConversations(signal); check(signal); publish({ conversations }); }, true),
        load: (value: string) => operation(async signal => {
            const conversation = await api.fetchChatConversation(value, signal);
            check(signal);
            if (conversation.archived) throw new Error('对话已归档，请先恢复');
            publish({ conversationId: conversation.id, messages: (conversation.messages || []).filter(message => message.role === 'user' || message.role === 'assistant').map(message => ({ id: message.id, role: message.role, content: message.content, promptTokens: message.promptTokens })) });
        }),
        restore: (value: string) => operation(async signal => {
            if (!api.archiveChat) throw new Error('当前工作区不支持恢复已归档对话');
            await api.archiveChat(value, false, signal); check(signal);
            publish({ conversations: state.conversations.map(item => item.id === value ? { ...item, archived: false } : item) });
        }, true),
        remove: (value: string) => operation(async signal => { await api.deleteChatConversation(value, signal); check(signal); publish({ conversations: state.conversations.filter(conversation => conversation.id !== value), ...(state.conversationId === value ? { conversationId: null, messages: [] } : {}) }); }),
        newConversation: () => { if (!state.busy && !state.listing) publish({ conversationId: null, messages: [], error: '' }); },
        stop: () => active?.abort(),
        dispose: () => { disposed = true; active?.abort(); active = null; listeners.clear(); }
    };
}
export type ChatClient = ReturnType<typeof createChatClient>;
