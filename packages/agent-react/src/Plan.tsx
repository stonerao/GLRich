import { Badge, Button, Spinner, TaskPlan } from '@w3d/ui';
import type { AgentRunResponse } from './api/types';
import type { AgentClient } from './core/client';
import type { AgentSnapshot } from './core/types';
import { AgentExecutionResults } from './execution/Results';
import { DesktopPlan, type DesktopPlanOptions } from './execution/DesktopPlan';
export { planShowsError } from './execution/issues';

const statuses: Record<string, string> = { CREATED: '已创建', PLANNING: '正在规划', READY: '计划就绪', AWAITING_CONFIRMATION: '等待确认', EXECUTING: '正在执行', VERIFYING: '正在核验', SUCCEEDED: '已完成', FAILED: '未完成', PAUSED: '已暂停', CANCELLED: '已取消' };
export function AgentPlan({ run, client, busy, state, unavailable = false, desktop, comparisons = new Map(), ...options }: { run: AgentRunResponse; client: AgentClient; busy: boolean; state?: AgentSnapshot; unavailable?: boolean; desktop?: boolean; comparisons?: Map<string, { message: string; error: boolean }> } & DesktopPlanOptions) {
    const partial = run.status === 'SUCCEEDED' && state?.execution?.run.id === run.id && state.execution.steps.some(step => step.result?.committed === true && step.result.completed === false);
    const invalidComparison = [...comparisons.values()].some(item => item.error);
    if (desktop && state) return <DesktopPlan key={run.id} run={run} client={client} state={state} busy={busy || unavailable} comparisons={comparisons} invalidComparison={invalidComparison} {...options} />;
    const actions = run.status === 'AWAITING_CONFIRMATION' ? <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => { void client.approval('REJECT'); }}>取消计划</Button><Button size="sm" variant="primary" disabled={busy || invalidComparison} onClick={() => { void client.approval('APPROVE'); }}>{busy && <Spinner />}确认计划</Button></div> : ['READY', 'EXECUTING', 'VERIFYING'].includes(run.status) ? <div className="react-agent-actions"><Button size="sm" disabled={busy} onClick={() => { void client.refresh(); }}>刷新任务</Button><Button size="sm" disabled={busy} onClick={() => { void client.resume(); }}>继续任务 / 发送回执</Button></div> : null;
    const replyOnly = run.status === 'SUCCEEDED' && run.plan?.steps.length === 0;
    return <TaskPlan className="react-agent-plan" aria-label="当前任务计划" title="任务计划" statusTone={partial ? 'warning' : run.status === 'SUCCEEDED' && !replyOnly ? 'success' : 'neutral'} statusLabel={partial ? '已保存，运行未完成' : replyOnly ? '已回复' : statuses[run.status] || run.status}
        prompt={run.resultSummary || run.plan?.summary || (run.status === 'PLANNING' ? '正在读取上下文并规划…' : '')} actions={actions}
        steps={run.plan?.steps.map(step => ({ id: step.key, title: step.title, meta: <Badge tone={step.riskLevel === 'WRITE' || step.riskLevel === 'DESTRUCTIVE' ? 'warning' : 'neutral'}>{step.toolName === 'w3d.call_component_method' ? '运行操作' : ({ READ: '读取', DRAFT: '草稿', WRITE: '写入', DESTRUCTIVE: '删除' })[step.riskLevel]}</Badge>,
            description: !step.executable || step.riskLevel === 'WRITE' ? <>{!step.executable && <small className="muted">此步骤需要手动完成</small>}{comparisons.has(step.key) && <small role={comparisons.get(step.key)?.error ? 'alert' : undefined} className={comparisons.get(step.key)?.error ? 'form-error' : 'muted'}>{comparisons.get(step.key)?.message}</small>}{step.riskLevel === 'WRITE' && <details><summary>查看更改内容</summary><pre>{JSON.stringify(step.input, null, 2)}</pre></details>}</> : undefined }))}>
        {run.error?.message && <p className="form-error" role="alert">{run.error.message}</p>}
        {run.status === 'CANCELLED' && <p role="status">操作已取消，已完成的步骤保留。</p>}
        {state && <AgentExecutionResults state={state} client={client} unavailable={unavailable} />}
    </TaskPlan>;
}
