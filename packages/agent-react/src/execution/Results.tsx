import { Badge, Button, Spinner } from '@w3d/ui';
import type { AgentStepExecution, AgentStepStatus } from '../api/types';
import type { AgentClient } from '../core/client';
import type { AgentSnapshot } from '../core/types';

export const statuses: Record<AgentStepStatus, string> = { PENDING: '尚未执行', RUNNING: '执行中', AWAITING_CONFIRMATION: '等待确认', AWAITING_CLIENT: '等待客户端回执', VERIFYING: '核验中', SUCCEEDED: '已完成', FAILED: '未完成', SKIPPED: '已略过', CANCELLED: '已取消', COMPENSATING: '恢复中', COMPENSATED: '已恢复' };
function ResultRow({ step, title, client }: { step: AgentStepExecution; title: string; client: AgentClient }) {
    const receipt = step.clientCallId ? client.localReceipt(step.clientCallId) : undefined;
    const awaiting = Boolean(receipt && !['SUCCEEDED', 'FAILED'].includes(step.status)), result = awaiting ? receipt?.result : step.result;
    const message = awaiting ? receipt?.errorMessage : step.errorMessage;
    const partial = result?.committed === true && result.completed === false;
    const pages = step.toolName === 'chart.list_pages' && Array.isArray(result?.pages) ? result.pages : undefined;
    return <li className="react-agent-step-result"><div><strong>{title}</strong><Badge tone={awaiting || partial ? 'warning' : step.status === 'SUCCEEDED' ? 'success' : step.status === 'FAILED' ? 'danger' : 'neutral'}>{awaiting ? receipt?.success ? '本机已执行，回执待确认' : '本机执行失败，回执待确认' : partial ? '已保存，运行未完成' : statuses[step.status]}</Badge></div>
        {message && <p role="status" className="form-error">{message}</p>}
        {pages && <p>共 {pages.length} 个页面{pages.length > 0 && '：' + pages.map(page => page.name).join('、')}</p>}
        {partial && <p role="status" className="form-error">{String(result.runtimeError || '工程已保存，请核对运行场景后继续。')}</p>}
        {result?.runtimeEffect === true && result.persisted === false && <p className="muted">此步骤仅操作当前运行场景，未保存工程。</p>}
        {result?.runtimeEffect === true && result.targetCurrent === false && <p role="status" className="form-error">执行后场景实例已变化，请核对当前画面。</p>}
        {result && <details><summary>查看详细结果</summary><pre>{JSON.stringify(result, null, 2)}</pre></details>}
    </li>;
}
export function AgentExecutionResults({ state, client, unavailable }: { state: AgentSnapshot; client: AgentClient; unavailable: boolean }) {
    const execution = state.execution?.run.id === state.run?.id ? state.execution : null;
    const busy = state.continuing || state.executing || state.submitting || state.stopping || state.approving || state.loadingExecution || state.applyingArtifact;
    const stopped = state.continuationStopped || execution?.continuation.stopped;
    const canContinue = !stopped && execution?.continuation.kind && !state.uncertain && !state.pendingContinuation && ['SUCCEEDED', 'FAILED'].includes(state.run?.status || '');
    return <section className="react-agent-execution" aria-label="操作执行结果">
        {state.loadingExecution && <p role="status"><Spinner label="读取执行回执" /></p>}
        {Boolean(execution?.continuation.attempts?.length) && <ol aria-label="重试记录">{execution!.continuation.attempts!.map((entry, index) => <li key={entry.key}>第 {index + 1} 次 · {entry.reason}</li>)}</ol>}
        {execution && execution.steps.length > 0 && <><div className="section-heading"><strong>执行结果</strong><small>{execution.steps.filter(step => step.status === 'SUCCEEDED' && step.result?.completed !== false).length} / {execution.steps.length} 已完成</small></div><ol>{execution.steps.map(step => <ResultRow key={step.id} step={step} title={state.run?.plan?.steps.find(plan => plan.key === step.key)?.title || step.toolName} client={client} />)}</ol></>}
        {state.executionError && <div role="alert" className="form-error">执行回执读取失败：{state.executionError}<Button size="sm" disabled={busy || unavailable} onClick={() => { void client.loadExecution(); }}>重读执行回执</Button></div>}
        {state.run?.error?.code === 'CLIENT_WRITE_UNCONFIRMED' && <p role="status">上次写入结果尚未确认，请先核对目标页面。</p>}
        {state.uncertain && <p role="status">执行结果尚未完全确认，请先核对回执；不会自动重放未知写入。</p>}
        {canContinue && <Button size="sm" disabled={busy || unavailable} onClick={() => { void client.continueAfterResults(); }}>根据结果生成下一步</Button>}
        {state.pendingContinuation && !state.continuing && <Button size="sm" disabled={busy || unavailable || state.uncertain} onClick={() => { void client.continueAfterResults(); }}>重试同一次续任务</Button>}
        {state.continuing && <p role="status"><Spinner />正在根据真实回执规划后续步骤…</p>}
        {state.continuationError && <p role="alert" className="form-error">{state.continuationError}</p>}
        {stopped && <p role="status">{stopped === 'retry_limit' ? '自动重试已用完 3 次，请查看修复记录。' : stopped === 'round_limit' ? '已达到续任务轮次上限，请核对已完成的操作后明确剩余需求。' : stopped === 'feedback_limit' ? '执行回执超过续任务预算，请缩小剩余任务范围。' : stopped}</p>}
    </section>;
}
