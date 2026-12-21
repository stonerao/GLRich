import { useEffect, type ComponentProps } from 'react';
import { createAgentClient as connectAgent, type AgentClient } from '@w3d/agent-react/core/client';
import * as api from '../../api/agent';
import { desktopAgentAvailable } from '../../desktop/tabs';
import { handoff } from '../../desktop/handoff';
import { AgentShell } from './Shell';

export function createAgentClient(options: Omit<Parameters<typeof connectAgent>[0], 'api' | 'desktop'>) {
    return connectAgent({ ...options, api, desktop: desktopAgentAvailable() ? { handoff } : undefined });
}

type Props = Omit<ComponentProps<typeof AgentShell>, 'client'> & {
    connect: (createClient: typeof createAgentClient) => () => void;
    client: AgentClient | null;
    showShell: boolean;
    shellKey: string;
};

export default function AgentRuntime({ connect, client, showShell, shellKey, ...props }: Props) {
    useEffect(() => connect(createAgentClient), [connect]);
    return client && showShell ? <AgentShell key={shellKey} client={client} {...props} /> : null;
}
