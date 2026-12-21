import { recoveryLimit, recoveryText, repairableFailure, repairPrompt, type RecoveryAttempt } from './recovery/prompt';
import { createHash } from 'node:crypto';
import { AgentRiskLevel, AgentRunScope, AgentRunStatus, AgentStepStatus, type AgentPlanDefinition } from './agent.types';
import type { AgentRun } from './entities/agent-run.entity';
import type { AgentStep } from './entities/agent-step.entity';

export type ContinuationKind = 'industrial-query' | 'task';
export interface TaskFeedback {
  error?: string;
  runId: string;
  results: Array<{ actionHash?: string; targetName?: string; fields?: string[]; toolName: string; riskLevel: AgentRiskLevel; status: AgentStepStatus; input: Record<string, unknown>; result: Record<string, unknown> | null; errorMessage: string | null }>;
}
export function continuationRequestId(runId: string, kind: ContinuationKind) {
  const hash = createHash('sha256').update(`${kind === 'task' ? 'agent-task' : 'industrial-query'}:${runId}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
export function executionContinuation(run: AgentRun, steps: AgentStep[], ledger?: { attempts: RecoveryAttempt[]; stopped: boolean }) {
  const terminal = [AgentRunStatus.SUCCEEDED, AgentRunStatus.FAILED].includes(run.status);
  const active = new Set([AgentStepStatus.RUNNING, AgentStepStatus.AWAITING_CLIENT, AgentStepStatus.VERIFYING, AgentStepStatus.COMPENSATING]);
  const repair = repairableFailure(run, steps);
  const eligible = repair || terminal && [AgentRunScope.CHART, AgentRunScope.W3D].includes(run.scope) && steps.length > 0 &&
    steps.some(step => [AgentStepStatus.SUCCEEDED, AgentStepStatus.FAILED].includes(step.status)) &&
    steps.every(step => step.executionTarget === 'client' && [AgentRiskLevel.READ, AgentRiskLevel.WRITE].includes(step.riskLevel) && !active.has(step.status));
  const queries = new Set(['get_page_state', 'list_actions', 'get_scene_summary', 'list_objects', 'get_object', 'get_view_objects', 'read_details']);
  const query = run.contextJson?.industrial?.kind !== 'task' && run.status === AgentRunStatus.SUCCEEDED && steps.every(step => step.status === AgentStepStatus.SUCCEEDED && step.riskLevel === AgentRiskLevel.READ && step.resultJson !== null && /^(chart|w3d)\.industrial_/.test(step.toolName) && queries.has(step.toolName.replace(/^(chart|w3d)\.industrial_/, '')));
  const kind: ContinuationKind = query ? 'industrial-query' : 'task', round = run.contextJson?.industrial?.round || 0;
  const recovery = run.contextJson?.industrial?.recovery;
  const attempts = ledger?.attempts || recovery?.attempts || [];
  const reserved = attempts.findIndex(attempt => attempt.key === 'repair:' + run.id);
  const nextAttempt = reserved >= 0 ? reserved + 1 : attempts.length + 1;
  const exhausted = repair && nextAttempt > recoveryLimit;
  const withinBudget = !exhausted && (!query || round <= 2);
  const unsafe = Boolean(run.conversationId) && run.status === AgentRunStatus.FAILED && !repair && !run.contextJson?.runtimeOnly;
  const batches = (run.contextJson?.industrial?.feedback || []) as TaskFeedback[];
  return { kind: eligible && withinBudget && !unsafe && !ledger?.stopped ? kind : null, repair, attempts, nextAttempt, rootRequestId: recovery?.root || run.contextJson?.industrial?.rootRequestId || run.clientRequestId,
    prompt: repair || attempts.length || run.status === AgentRunStatus.FAILED && !run.contextJson?.runtimeOnly ? repairPrompt(run.inputText, [...batches.filter(batch => Array.isArray(batch.results)), taskFeedback(run, steps)], attempts) : undefined, clientRequestId: continuationRequestId(run.id, kind), stopped: ledger?.stopped ? '用户已停止自动修复' : exhausted ? 'retry_limit' : eligible && !withinBudget ? 'round_limit' : null,
    editorInstanceId: run.contextJson?.editorInstanceId || null };
}
export function taskFeedback(run: AgentRun, steps: AgentStep[]): TaskFeedback {
  const results = steps.map(step => {
    const input = step.inputJson;
    const target = run.contextJson?.components?.find(component => component.id === (input.id || input.componentId || input.targetId));
    const config = input.config;
    const fields = config && typeof config === 'object' ? Object.keys(config).slice(0, 24).map(recoveryText) : undefined;
    return { toolName: step.toolName, riskLevel: step.riskLevel, status: step.status, input,
      targetName: target?.name && recoveryText(target.name), fields,
      result: step.resultJson, errorMessage: step.errorMessage };
  });
  return { runId: run.id, ...(run.errorCode ? { error: recoveryText(run.errorCode + ' ' + (run.errorMessage || '')) } : {}), results };
}
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const actionHash = (tool: string, input: Record<string, unknown>) => createHash('sha256').update(canonical([tool, input])).digest('hex');

export function compactRepairFeedback(batches: TaskFeedback[]): TaskFeedback[] {
  return batches.map(batch => ({ ...batch, results: batch.results.map(step => ({
    ...step, actionHash: actionHash(step.toolName, step.input),
    input: Object.fromEntries(Object.entries(step.input).filter(([key, value]) =>
      ['name', 'target', 'type', 'mode', 'field', 'sourceField', 'targetField'].includes(key) && typeof value === 'string')
      .map(([key,value]) => [key, recoveryText(String(value))])),
    result: step.result ? { committed: step.result.committed === true, completed: step.result.completed,
      runtimeError: recoveryText(String(step.result.runtimeError || '')) } : null,
    errorMessage: step.errorMessage ? recoveryText(step.errorMessage) : null,
  })) }));
}
export function repairChangesPlan(plan: AgentPlanDefinition, feedback: TaskFeedback[]) {
  const attempts = feedback.flatMap(batch => batch.results);
  const failed = new Set(attempts.filter(step => step.status === AgentStepStatus.FAILED).map(step => step.actionHash || actionHash(step.toolName, step.input)));
  return plan.steps.length > 0 && plan.steps.every(step => !failed.has(actionHash(step.toolName, step.input)));
}

export function omitCompletedTaskWrites(plan: AgentPlanDefinition, feedback: TaskFeedback[]): AgentPlanDefinition {
  const completed = new Set(feedback.flatMap(batch => batch.results.filter(result => result.status === AgentStepStatus.SUCCEEDED && result.riskLevel === AgentRiskLevel.WRITE).map(result => canonical([result.toolName, result.input]))));
  const kept = plan.steps.filter(step => step.riskLevel !== AgentRiskLevel.WRITE || !completed.has(actionHash(step.toolName, step.input)));
  if (kept.length === plan.steps.length) return plan;
  return { ...plan, summary: kept.length ? `${plan.summary}\n已保留此前成功的操作，本轮只执行新增步骤。` : '本轮没有新增操作，未重复执行已成功的更改。',
    steps: kept.map((step, index) => ({ ...step, key: `step-${index + 1}`, dependsOn: index ? [`step-${index}`] : [] })) };
}
