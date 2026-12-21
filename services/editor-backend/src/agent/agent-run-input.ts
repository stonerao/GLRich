import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CreateAgentRunInput } from './agent-run.contract';
import { AgentRunContext, AgentRunScope } from './agent.types';

/** 在进入持久化层前规范化幂等请求的确定性字段。 */
export function normalizeCreateAgentRunInput(
  input: CreateAgentRunInput,
): CreateAgentRunInput {
  const userId = input.userId.trim();
  const clientRequestId = input.clientRequestId.trim();
  const inputText = input.inputText.trim();
  if (!userId || !clientRequestId || !inputText) {
    throw new BadRequestException(
      'userId、clientRequestId 和 inputText 不能为空',
    );
  }
  if (!Object.values(AgentRunScope).includes(input.scope)) {
    throw new BadRequestException('scope 无效');
  }
  return {
    ...input,
    userId,
    clientRequestId,
    inputText,
    projectId: input.projectId?.trim() || null,
    conversationId: input.conversationId?.trim() || null,
    pageUid: input.pageUid?.trim() || null,
    baseRevision: input.baseRevision?.trim() || null,
    contextJson: normalizeContext(input.contextJson),
  };
}

/** 请求摘要用于识别同一幂等键是否被不同内容复用。 */
export function hashAgentRunRequest(input: CreateAgentRunInput): string {
  const canonicalRequest = JSON.stringify({
    inputText: input.inputText,
    scope: input.scope,
    projectId: input.projectId ?? null,
    conversationId: input.conversationId ?? null,
    pageUid: input.pageUid ?? null,
    baseRevision: input.baseRevision ?? null,
    contextJson: input.contextJson ?? null,
  });
  return createHash('sha256').update(canonicalRequest).digest('hex');
}

/** SSE 查询只接受 MySQL BIGINT 可表达的非负整数文本。 */
export function normalizeAgentEventSeq(value: string): string {
  try {
    const eventSeq = BigInt(value);
    if (eventSeq < 0n) {
      throw new Error('negative');
    }
    return eventSeq.toString();
  } catch {
    throw new BadRequestException('afterEventSeq 必须是非负整数');
  }
}

function normalizeContext(
  context: AgentRunContext | null | undefined,
): AgentRunContext | null {
  if (!context) {
    return null;
  }
  return {
    source: context.source,
    ...(context.runtimeOnly === true ? { runtimeOnly: true } : {}),
    ...(context.industrial ? { industrial: context.industrial } : {}),
    ...(context.resolutionProfile ? { resolutionProfile: { ...context.resolutionProfile } } : {}),
    ...(context.componentFingerprint ? { componentFingerprint: context.componentFingerprint } : {}),
    ...(context.contentFingerprint ? { contentFingerprint: context.contentFingerprint } : {}),
    ...(context.canvas ? { canvas: { ...context.canvas } } : {}),
    attachmentIds: context.attachmentIds ?? [],
    selectedComponentIds: context.selectedComponentIds ?? [],
    referencedComponentId: context.referencedComponentId,
    selectedData: context.selectedData,
    ...(context.skillIds?.length ? { skillIds: [...new Set(context.skillIds)].sort() } : {}),
    editorInstanceId: context.editorInstanceId?.trim() || undefined,
    editorKind: context.editorKind,
    route: context.route?.trim() || undefined,
    currentPanel: context.currentPanel?.trim() || undefined,
    components: (context.components ?? []).map((component) => ({
      id: component.id.trim(),
      name: component.name.trim(),
      type: component.type.trim(),
    })),
    availableActions: (context.availableActions ?? []).map((action) =>
      action.trim(),
    ),
    locale: context.locale?.trim() || undefined,
  };
}
