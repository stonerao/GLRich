import type { AgentClientToolCall, AgentRunResponse } from '../api/types';
import type { AgentArtifact } from '../core/types';
import { normalizeAgentHttpAccessDraftInput, hashAgentHttpAccessDraft } from './http';
import { AGENT_DATA_BINDING_DRAFT_TOOLS, normalizeAgentDataBindingDraftInput, hashAgentDataBindingDraft } from './binding/schema';
import { AGENT_CHART_DASHBOARD_DRAFT_TOOL, normalizeAgentDashboardDraftInput, hashAgentDashboardDraft } from './dashboard/schema';
import { AGENT_DASHBOARD_DESIGN_TOOL, normalizeDashboardDesign } from './dashboard/design';
import { sha256Text } from '../core/hash';
import { CUSTOM_DRAFT_TOOL, hashCustomDraft, normalizeCustomDraft } from './custom/schema';
import { COMBINATION_DRAFT_TOOL, hashCombinationDraft, normalizeCombinationDraft } from './combination/schema';

export const isReviewTool = (toolName: string) => toolName === COMBINATION_DRAFT_TOOL || toolName === CUSTOM_DRAFT_TOOL || toolName === 'data.fill_http_access_draft' || AGENT_DATA_BINDING_DRAFT_TOOLS.has(toolName) || [AGENT_CHART_DASHBOARD_DRAFT_TOOL, AGENT_DASHBOARD_DESIGN_TOOL].includes(toolName);
export async function normalizeArtifact(run: AgentRunResponse, call: Pick<AgentClientToolCall, 'stepKey' | 'callId' | 'input' | 'toolName'>): Promise<AgentArtifact> {
    const base = { key: run.id + ':' + call.stepKey, runId: run.id, callId: call.callId };
    if (call.toolName === COMBINATION_DRAFT_TOOL) {
        const envelope = normalizeCombinationDraft(call.input);
        return { ...base, kind: 'combination', envelope, hash: await hashCombinationDraft(envelope) };
    }
    if (call.toolName === CUSTOM_DRAFT_TOOL) {
        const envelope = normalizeCustomDraft(call.input);
        return { ...base, kind: 'custom', envelope, hash: await hashCustomDraft(envelope) };
    }
    if (call.toolName === AGENT_CHART_DASHBOARD_DRAFT_TOOL) {
        const envelope = normalizeAgentDashboardDraftInput(call.input);
        return { ...base, kind: 'dashboard', envelope, hash: await hashAgentDashboardDraft(envelope) };
    }
    if (call.toolName === AGENT_DASHBOARD_DESIGN_TOOL) {
        const design = normalizeDashboardDesign(call.input);
        return { ...base, kind: 'dashboard-design', design, hash: await sha256Text(JSON.stringify(design)) };
    }
    if (AGENT_DATA_BINDING_DRAFT_TOOLS.has(call.toolName)) {
        const envelope = normalizeAgentDataBindingDraftInput(call.input);
        return { ...base, kind: 'binding', envelope, hash: await hashAgentDataBindingDraft(envelope) };
    }
    const envelope = normalizeAgentHttpAccessDraftInput(call.input);
    return { ...base, kind: 'http', envelope, hash: await hashAgentHttpAccessDraft(envelope) };
}
