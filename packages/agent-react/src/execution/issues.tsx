import { Button } from '@w3d/ui';
import { CircleAlert, Cpu, Pencil } from 'lucide-react';
import type { AgentRunResponse, AgentStepExecution } from '../api/types';
import type { AgentSnapshot } from '../core/types';

interface Issue { title: string; text: string; code?: string | null; budget: boolean }

const tokenCounts = /当前输入估算\s*([\d,]+)\s*Token.*?可用输入预算\s*([\d,]+)\s*Token/i;
const budgetError = /AI_INPUT_BUDGET_EXCEEDED|context_length_exceeded|maximum context length|prompt is too long|超[出过]可用输入预算|上下文(?:长度)?超限/i;
const normalized = (text: string) => text.replace(/\s+/g, ' ').trim();
const issueKey = (text: string, code?: string | null) => budgetError.test(code || '') || budgetError.test(text) ? 'budget' : normalized(text);

export function collectIssues(run: AgentRunResponse, state: AgentSnapshot, steps: AgentStepExecution[]) {
    const issues = new Map<string, Issue>();
    function add(title: string, message?: string | null, code?: string | null) {
        const text = message?.trim() || code;
        if (!text) return;
        const key = issueKey(text, code);
        if (!issues.has(key) || key === 'budget' && tokenCounts.test(text)) {
            issues.set(key, { title, text, code, budget: key === 'budget' });
        }
    }
    add('任务未完成', run.error?.message, run.error?.code);
    for (const step of steps) {
        add('步骤未完成', step.errorMessage, step.errorCode);
        if (typeof step.result?.runtimeError === 'string') add('场景操作提示', step.result.runtimeError);
        if (step.result?.runtimeEffect === true && step.result.targetCurrent === false) add('场景实例已变化', '请核对当前画面。');
    }
    if (state.run?.id === run.id) {
        add('执行回执读取失败', state.executionError);
        add('后续任务规划失败', state.continuationError);
    }
    return issues;
}

// 消息区和计划共用同一判断，只合并当前运行真正展示的原因。
export function planShowsError(state: AgentSnapshot, text: string) {
    const run = state.run;
    if (!run || !text.trim()) return false;
    if (state.uncertain && /^(上次写入结果尚未确认|执行回执尚未确认)/.test(text)) return true;
    const issues = collectIssues(run, state, state.execution?.run.id === run.id ? state.execution.steps : []);
    return issues.has(issueKey(text)) || [...issues.values()].some(issue =>
        normalized(issue.text) === normalized(text) || Boolean(issue.code && normalized(issue.code + ' ' + issue.text) === normalized(text)));
}

function tokenCount(value: string) {
    return Number(value.replaceAll(',', '')).toLocaleString('zh-CN');
}

export function PlanIssue({ issue, run, busy, onSwitchModel, onEditInput }: {
    issue: Issue; run: AgentRunResponse; busy: boolean;
    onSwitchModel?: () => void; onEditInput?: (input: string) => void;
}) {
    if (issue.code === 'AGENT_USER_STOPPED') return <p role="status">已停止后续操作。已完成的修改会保留，请核对停止时仍在执行的操作。</p>;
    const counts = tokenCounts.exec(issue.text);
    const technical = issue.budget || issue.text === issue.code || issue.text.length > 260 ||
        /^(?:Error:|Request failed|HTTP \d+|\{)|\n\s*at\s+/i.test(issue.text);
    return <section className="agent-trace-issue" role="alert">
        <strong><CircleAlert size={16} aria-hidden />{issue.budget ? '输入超过模型的上下文上限' : issue.title}</strong>
        {issue.budget ? <>
            <p>{counts && <>预计需要 {tokenCount(counts[1])} Token，当前可用 {tokenCount(counts[2])} Token。</>}请切换到上下文更长的模型，或减少引用和附件后分批发送。</p>
            <div className="react-agent-actions">
                {onSwitchModel && <Button size="sm" disabled={busy} onClick={onSwitchModel}><Cpu size={14} aria-hidden />切换模型</Button>}
                {onEditInput && run.input && <Button size="sm" disabled={busy} onClick={() => onEditInput(run.input)}><Pencil size={14} aria-hidden />编辑问题</Button>}
            </div>
        </> : !technical && <p>{issue.text}</p>}
        {(technical || issue.code) && <details><summary>{issue.budget ? '查看输入详情' : '查看错误详情'}</summary>
            <pre>{[issue.code, technical && issue.text !== issue.code && issue.text].filter(Boolean).join('\n')}</pre>
        </details>}
    </section>;
}
