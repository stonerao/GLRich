import { industrialAgentTools } from '@w3d/industrial';
import type { IndustrialRuntimeHost } from './runtime';

export function industrialToolsForHost(host?: IndustrialRuntimeHost) {
    const names = host?.availableTools?.();
    return names ? industrialAgentTools.filter(tool => names.includes(tool.name)) : industrialAgentTools;
}
