import { Badge, Button, Spinner } from '@w3d/ui';
import { ChevronRight, Circle, CircleAlert, CircleCheck, ClipboardCheck } from 'lucide-react';
import type { AgentRunResponse } from '../api/types';
import type { AgentClient } from '../core/client';
import type { AgentSnapshot } from '../core/types';
import { collectIssues, PlanIssue } from './issues';
import { duration, progress, stepLabel, stepTarget, traceSteps, type TraceStep } from './trace';
import './plan.css';

export interface DesktopPlanOptions {
    onSwitchModel?: () => void;
    onEditInput?: (input: string) => void;
    targetLabel?: string;
}

type Comparison = { message: string; error: boolean };
interface Props extends DesktopPlanOptions {
    run: AgentRunResponse;
    state: AgentSnapshot;
    client: AgentClient;
    busy: boolean;
    comparisons: Map<string, Comparison>;
    invalidComparison: boolean;
}

const scopes = { PROJECT: '项目', PAGE: '页面', CHART: '二维画布', W3D: '三维场景', DATA: '数据', ASSET: '资源', COMPONENT: '组件' };
const sources = { client: '本机', server: '服务端', manual: '手动' };
const stoppedReasons: Record<string, string> = {
    retry_limit: '自动重试已用完 3 次，请查看重试记录。',
    round_limit: '已达到续任务轮次上限，请核对已完成的操作后明确剩余需求。',
    feedback_limit: '执行回执超过续任务预算，请缩小剩余任务范围。',
};

function StepRow({ row, comparison, approval }: { row: TraceStep; comparison?: Comparison; approval: boolean }) {
    const { plan, execution, result } = row;
    const target = plan && stepTarget(plan);
    const time = duration(execution);
    const pages = execution?.toolName === 'chart.list_pages' && Array.isArray(result?.pages) ? result.pages : undefined;
    const warning = plan?.riskLevel === 'WRITE' || plan?.riskLevel === 'DESTRUCTIVE';
    const failed = row.partial || execution?.status === 'FAILED' || row.receipt?.success === false;
    return <li className="agent-trace-step" data-active={row.active || undefined}>
        {approval ? null : row.completed ? <CircleCheck size={15} className="is-done" aria-hidden /> : failed ? <CircleAlert size={15} className="is-warning" aria-hidden /> : row.active ? <Spinner /> : <Circle size={14} aria-hidden />}
        <div>
            <div className="agent-trace-line">
                {plan && (approval || !plan.executable) && <Badge tone={warning ? 'warning' : 'neutral'}>{stepLabel(plan)}</Badge>}
                <span>{row.title}</span>
                {!approval && <small>{row.label}{time && ' · ' + time}</small>}
            </div>
            {target && <p>目标 · {target}</p>}
            {comparison && <p role={comparison.error ? 'alert' : undefined} className={comparison.error ? 'form-error' : undefined}>{comparison.message}</p>}
            {pages && <p>共 {pages.length} 个页面{pages.length > 0 && ' · ' + pages.map(page => page.name).join('、')}</p>}
            <details>
                <summary>{approval ? '查看操作详情' : result ? '查看操作与回执' : '查看操作详情'}</summary>
                <p>{plan && sources[plan.executionTarget] + ' · '}{plan?.toolName || execution?.toolName}</p>
                {plan && Object.keys(plan.input).length > 0 && <pre>{JSON.stringify(plan.input, null, 2)}</pre>}
                {result && <><small>{row.receipt ? '本机回执' : '执行回执'}</small><pre>{JSON.stringify(result, null, 2)}</pre></>}
            </details>
        </div>
    </li>;
}

function Approval({ run, client, busy, invalidComparison, children }: Pick<Props, 'run' | 'client' | 'busy' | 'invalidComparison'> & { children: React.ReactNode }) {
    const steps = run.plan?.steps || [];
    const addOnly = steps.length > 0 && steps.every(step => step.executable && step.riskLevel === 'WRITE' && ['chart.add_component', 'page.add_component', 'w3d.add_component'].includes(step.toolName));
    const decide = (decision: 'APPROVE' | 'REJECT') => {
        const current = client.getSnapshot().run;
        if (current?.id !== run.id || current.planHash !== run.planHash) return;
        void client.approval(decision);
    };
    return <section className="react-agent-approval" aria-label="确认本次变更">
        <strong><ClipboardCheck size={17} aria-hidden />{addOnly ? '确认添加到' + scopes[run.scope] + '？' : '确认本次操作？'}</strong>
        {children}
        <div className="react-agent-actions">
            <Button size="sm" disabled={busy || !run.planHash} onClick={() => decide('REJECT')}>取消计划</Button>
            <Button size="sm" variant="primary" disabled={busy || !run.planHash || invalidComparison || !steps.length} onClick={() => decide('APPROVE')}>{addOnly ? '确认添加' : '确认计划'}</Button>
        </div>
    </section>;
}

export function DesktopPlan({ run, state, client, busy, comparisons, invalidComparison, targetLabel, ...options }: Props) {
    const execution = state.execution?.run.id === run.id ? state.execution : null;
    const current = state.run?.id === run.id;
    const rows = traceSteps(run, execution?.steps || [], client);
    const issues = collectIssues(run, state, rows.flatMap(({ execution: step, receipt }) => {
        if (!step) return [];
        return receipt ? [{ ...step, errorMessage: receipt.errorMessage || null, errorCode: receipt.errorCode || null, result: receipt.result || null }] : [step];
    }));
    const approval = run.status === 'AWAITING_CONFIRMATION';
    const resumable = ['READY', 'EXECUTING', 'VERIFYING'].includes(run.status);
    const working = current && state.executing;
    const loading = current && state.loadingExecution;
    const continuing = current && state.continuing;
    const pending = current && state.pendingContinuation;
    const stopped = (current && state.continuationStopped) || execution?.continuation.stopped;
    const attempts = execution?.continuation.attempts;
    const receipt = rows.find(row => row.receipt)?.receipt;
    const uncertain = current && state.uncertain;
    const unconfirmed = run.error?.code === 'CLIENT_WRITE_UNCONFIRMED' || rows.some(row => row.execution?.errorCode === 'CLIENT_WRITE_UNCONFIRMED' || row.receipt?.errorCode === 'CLIENT_WRITE_UNCONFIRMED');
    const failedRead = current && Boolean(state.executionError);
    const canContinue = !stopped && execution?.continuation.kind && ['SUCCEEDED', 'FAILED'].includes(run.status);
    const locked = !current || busy || loading || working || continuing || state.approving || state.applyingArtifact || state.stopping || state.submitting;
    const incomplete = rows.some(row => row.partial);
    const showSteps = rows.length > 0 || Boolean(attempts?.length);
    const time = duration(run);
    const scope = [targetLabel || run.pageUid || run.projectId, scopes[run.scope], run.runtimeOnly && '仅运行'].filter(Boolean).join(' · ');
    const body = <>
        <p className="agent-trace-target">{scope}</p>
        {rows.length > 0 && <ol aria-label={approval ? '本次审批的全部操作' : '任务步骤'}>
            {rows.map(row => <StepRow key={row.key} row={row} comparison={comparisons.get(row.key)} approval={approval} />)}
        </ol>}
        {attempts && attempts.length > 0 && <details><summary>重试记录 · {attempts.length} 次</summary>
            {attempts.map((entry, index) => <p key={entry.key}>第 {index + 1} 次 · {entry.reason}</p>)}
        </details>}
    </>;
    if (!showSteps && !issues.size && !pending && !continuing && !stopped && !uncertain && !canContinue && run.status === 'SUCCEEDED') return null;
    const hasError = run.status === 'FAILED' || incomplete || unconfirmed || uncertain || failedRead;
    const active = working || run.status === 'PLANNING' || run.status === 'CREATED';
    const summary = <>
        {active ? <Spinner /> : hasError ? <CircleAlert className="is-warning" size={16} aria-hidden /> : run.status === 'SUCCEEDED' && rows.every(row => row.completed) ? <CircleCheck size={16} className="is-done" aria-hidden /> : <Circle size={15} aria-hidden />}
        <span>{progress(run, rows, working)}{time && ' · ' + time}</span>
    </>;
    return <section className="react-agent-plan agent-trace" data-run-id={run.id} aria-label="当前任务计划">
        {approval ? <Approval run={run} busy={locked} client={client} invalidComparison={invalidComparison}>{body}</Approval>
            : showSteps ? <details className="agent-trace-details" open={active || run.status === 'READY' || hasError}>
                <summary>{summary}<ChevronRight size={15} aria-hidden /></summary>{body}
            </details> : !issues.size && run.status !== 'SUCCEEDED' && <div className="agent-trace-line" role="status">{summary}</div>}
        {run.status === 'CANCELLED' && rows.some(row => row.completed) && <p role="status">已完成的步骤保留。</p>}
        {[...issues].map(([key, issue]) => <PlanIssue key={key} issue={issue} run={run} busy={locked} {...options} />)}
        {loading && <p role="status"><Spinner label="读取执行回执" /></p>}
        {(unconfirmed || uncertain && !receipt) && <p role="status">请先核对目标页面和执行回执，系统不会重放结果未知的写入。</p>}
        {receipt && !working && <p role="status">已保留本机回执。重发这条回执不会再次执行该步骤。</p>}
        {current && (resumable || failedRead || uncertain || unconfirmed) && <div className="react-agent-actions">
            {failedRead || unconfirmed ? <Button size="sm" disabled={locked} onClick={() => { void client.loadExecution(); }}>重读执行回执</Button>
                : <Button size="sm" disabled={locked} onClick={() => { void client.refresh(); }}>刷新任务</Button>}
            {resumable && !failedRead && (receipt || !uncertain && !unconfirmed) && <Button size="sm" disabled={locked} onClick={() => { void client.resume(); }}>{receipt ? '重发回执并继续' : '继续任务 / 发送回执'}</Button>}
        </div>}
        {current && !continuing && (pending || canContinue) && !uncertain && !unconfirmed && !failedRead &&
            <Button size="sm" disabled={locked} onClick={() => { void client.continueAfterResults(); }}>{pending ? '重试同一次续任务' : '根据结果生成下一步'}</Button>}
        {continuing && <p role="status"><Spinner />正在根据执行回执规划后续步骤…</p>}
        {stopped && <p role="status">{stoppedReasons[stopped] || stopped}</p>}
    </section>;
}
