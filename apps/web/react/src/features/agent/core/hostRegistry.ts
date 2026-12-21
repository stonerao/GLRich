import type { AgentHost } from '@w3d/agent-react/core/types';

export function createAgentHostRegistry(fallback: () => AgentHost, changed: () => void) {
    let hosts: AgentHost[] = [];
    const registered = () => hosts.at(-1) || null;
    return {
        current: () => registered() || fallback(), registered,
        register(host: AgentHost) { hosts.push(host); changed(); return () => { hosts = hosts.filter(item => item !== host); changed(); }; },
        activate(key: string): boolean {
            const index = hosts.map(host => host.key).lastIndexOf(key);
            if (index < 0) return false;
            if (index === hosts.length - 1) return true;
            const [host] = hosts.splice(index, 1); hosts.push(host); changed(); return true;
        }
    };
}
