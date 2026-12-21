import { industrialAgentTools, validateIndustrialAgentArguments, validateIndustrialAgentEnvelope } from '@w3d/industrial';
import { AgentRiskLevel } from '../agent.types';
import type { AgentToolDefinition } from '../agent-tool-catalog.service';

const businessWrites = new Set(['create_task', 'advance_task', 'update_alarm', 'recover_signal', 'save_inspection_record']);

export const industrialToolCatalog: AgentToolDefinition[] = industrialAgentTools.map(tool => ({
  name: `industrial_${tool.name}`,
  aliases: [],
  riskLevel: businessWrites.has(tool.name) ? AgentRiskLevel.WRITE : AgentRiskLevel.READ,
  requiresConfirmation: businessWrites.has(tool.name),
  executionTarget: 'client',
  inputSchema: { sceneRef: 'string', pageUid: 'string', workspace: 'string', process: 'string', args: 'object' },
  industrial: tool,
}));

export function validateIndustrialToolInput(tool: AgentToolDefinition, input: Record<string, unknown>) {
  if (!tool.industrial) return;
  validateIndustrialAgentEnvelope(tool.industrial.name, input);
  validateIndustrialAgentArguments(tool.industrial.name, input.args ?? {});
}
