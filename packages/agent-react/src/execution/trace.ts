import type { AgentPlanStep, AgentRunResponse, AgentStepExecution } from '../api/types';
import type { AgentClient } from '../core/client';
import { statuses } from './Results';

export function duration(record?: { startedAt: string | null; completedAt: string | null }) {
    if (!record?.startedAt || !record.completedAt) return '';
    const elapsed = Date.parse(record.completedAt) - Date.parse(record.startedAt);
    if (!Number.isFinite(elapsed) || elapsed < 0) return '';
    if (elapsed < 1000) return '不足 1 秒';
    const seconds = Math.round(elapsed / 1000);
    return seconds < 60 ? seconds + ' 秒' : Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒';
}

export function stepLabel(step: AgentPlanStep) {
    if (!step.executable || step.executionTarget === 'manual') {
        return { DESTRUCTIVE: '需手动删除', WRITE: '需手动写入', READ: '需手动读取', DRAFT: '需手动完成' }[step.riskLevel];
    }
    if (step.toolName === 'w3d.call_component_method' || step.toolName === 'chart.control_scene') return '仅运行，不保存';
    if (step.riskLevel === 'WRITE' && /^(page|chart|w3d)\./.test(step.toolName)) return '写入并保存';
    return { READ: '读取', DRAFT: '生成草稿', WRITE: '写入', DESTRUCTIVE: '删除' }[step.riskLevel];
}

// 标题之外再显示工具实际接收的目标，避免同名操作难以区分。
export function stepTarget(step: AgentPlanStep) {
    const input = step.input;
    const names = (values: unknown[]) => [...new Set(values.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())))];
    if (step.toolName === 'chart.rename_page') return names([input.from, input.to]).join(' → ');
    if (step.toolName === 'chart.update_page_scene_components') return names([input.layerName || input.layerId, input.sceneId, input.componentId]).join(' / ');
    if (step.toolName === 'w3d.build_model_scene' && Array.isArray(input.models)) return input.models.join('、');
    const target = names([input.target, input.name, input.query, input.componentId, input.id, input.type])[0];
    return target && !step.title.includes(target) ? target : '';
}

function describeStep(plan: AgentPlanStep | undefined, execution: AgentStepExecution | undefined, client: AgentClient) {
    const status = execution?.status;
    const active = status === 'RUNNING' || status === 'AWAITING_CLIENT' || status === 'VERIFYING' || status === 'COMPENSATING';
    const cached = active && execution?.clientCallId ? client.localReceipt(execution.clientCallId) : undefined;
    // 已落库的终态优先，只有当前调用的未确认回执可供重发。
    const receipt = cached && cached.clientCallId === execution?.clientCallId ? cached : undefined;
    const result = receipt ? receipt.result : execution?.result;
    const saved = status === 'SUCCEEDED' && result?.committed === true;
    const partial = saved && result?.completed === false;
    const completed = status === 'SUCCEEDED' && result?.completed !== false;
    const runtime = result?.runtimeEffect === true && result.persisted === false;
    let label = status ? statuses[status] : '尚无回执';
    if (receipt) label = receipt.success ? '本机已执行，回执待确认' : '本机执行失败，回执待确认';
    else if (partial) label = '已保存，运行未完成';
    else if (saved) label = '已保存';
    else if (completed && runtime) label = '仅运行，未保存工程';
    else if (completed && result?.unchanged === true) label = '无变更';
    else if (!completed && status === 'SUCCEEDED') label = '运行未完成';
    return { key: plan?.key || execution!.key, title: plan?.title || execution!.toolName, plan, execution, active, receipt, result, saved, partial, completed, runtime, label };
}

export function traceSteps(run: AgentRunResponse, steps: AgentStepExecution[], client: AgentClient) {
    const remaining = new Map(steps.map(step => [step.key, step]));
    const rows = (run.plan?.steps || []).map(plan => {
        const row = describeStep(plan, remaining.get(plan.key), client);
        remaining.delete(plan.key);
        return row;
    });
    for (const step of remaining.values()) rows.push(describeStep(undefined, step, client));
    return rows;
}

export type TraceStep = ReturnType<typeof describeStep>;

const runLabels = {
    CREATED: '已创建任务', PLANNING: '正在规划', READY: '计划就绪', AWAITING_CONFIRMATION: '等待确认',
    EXECUTING: '正在执行', VERIFYING: '正在核验', SUCCEEDED: '任务已完成', FAILED: '任务未完成', PAUSED: '任务已暂停', CANCELLED: '操作已取消',
};

export function progress(run: AgentRunResponse, rows: TraceStep[], executing: boolean) {
    const completed = rows.filter(row => row.completed).length;
    const total = rows.length;
    const working = executing || run.status === 'EXECUTING' || run.status === 'VERIFYING';
    const current = working ? rows.findIndex(row => row.active) : -1;
    if (rows.some(row => row.receipt)) return '本机回执待确认';
    if (current >= 0) return rows[current].title + ' · 第 ' + (current + 1) + ' 步，共 ' + total + ' 步';
    const hasReceipts = rows.some(row => row.execution);
    const count = hasReceipts && total ? ' · 已完成 ' + completed + '/' + total + ' 步' : '';
    if (rows.some(row => row.partial)) return '已保存，运行未完成' + count;
    if (working) return (run.status === 'VERIFYING' ? '正在核验' : '正在执行') + count;
    if (run.status !== 'SUCCEEDED') return runLabels[run.status] + count;
    if (completed && completed === total) {
        const effect = rows.some(row => row.saved) ? ' · 已保存' : rows.some(row => row.runtime) ? ' · 仅运行，未保存工程' : '';
        return '已完成 ' + total + ' 个步骤' + effect;
    }
    if (total) return hasReceipts ? '任务已结束' + count : '任务已结束，尚无步骤回执';
    return runLabels.SUCCEEDED;
}
