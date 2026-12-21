import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AgentHost } from '../core/types';
import { createChatClient, emptyChatSnapshot, type ChatClient } from './client';

const subscribeEmpty = () => () => undefined, getEmpty = () => emptyChatSnapshot;
export function useChatConversation(host: () => AgentHost, userId: string, options: Pick<Parameters<typeof createChatClient>[0], 'api' | 'identity'> & { desktop?: boolean }) {
    const current = host(), supported = Boolean(current.chatContext) || Boolean(options.desktop), [client, setClient] = useState<ChatClient | null>(null);
    const { identity, api } = options, currentIdentity = identity();
    useEffect(() => {
        if (!supported) { setClient(null); return; }
        const next = createChatClient({ host, ownerKey: current.key, identity, api }); setClient(next);
        return () => next.dispose();
    }, [host, current.key, supported, userId, identity, api, currentIdentity]);
    const active = supported && client?.ownerKey === current.key ? client : null;
    const state = useSyncExternalStore(active?.subscribe || subscribeEmpty, active?.getSnapshot || getEmpty);
    return { client: active, state };
}
