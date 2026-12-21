import type { W3DAgentCommandHandler, W3DAgentCommandResult } from '@w3d/editor-w3d-react/host';
import type { AgentClient } from '../../core/client';

export function createW3DTextCommand({ client, ownerKey, activate, isCurrent }: { client: AgentClient; ownerKey: string; activate(): void; isCurrent(): boolean }): W3DAgentCommandHandler {
    return async (rawText, options = {}) => {
        const text = String(rawText || '').trim();
        if (!text) return { success: false, message: 'empty_w3d_command', pending: false };
        activate();
        await client.restore();
        if (!isCurrent()) throw new Error('场景 Agent 所属实例已变化，请在当前编辑器重新发送');
        const before = client.getSnapshot(), command = text.replace(/\s+/g, '');
        const confirming = /^(确认|确定|执行|可以|继续)$/.test(command), cancelling = /^(取消|不要|停止|算了)$/.test(command);
        let accepted = false;
        if (confirming || cancelling) {
            const target = cancelling && before.pending ? before.pending : before.run;
            const targetOwner = cancelling && before.pending ? before.pending.context?.editorInstanceId : before.run?.editorInstanceId;
            if (!target || target.scope !== 'W3D' || targetOwner !== ownerKey) throw new Error('当前编辑器没有所属的待处理计划');
            if (cancelling && !before.pending && before.run && ['SUCCEEDED', 'CANCELLED'].includes(before.run.status)) return { success: false, message: '当前计划已经结束', pending: false, runId: before.run.id, status: before.run.status };
            if (cancelling) await client.stop();
            else {
                const run = before.run!;
                if (before.executing || before.approving || before.stopping || before.submitting) return { success: false, message: '当前任务正在处理，请稍后重试', pending: true, runId: run.id };
                if (run.status === 'AWAITING_CONFIRMATION') await client.approval('APPROVE');
                else if (run.status === 'READY') await client.resume();
                else return { success: false, message: '当前计划没有待确认或待执行的步骤', pending: false, runId: run.id, status: run.status };
            }
            accepted = true;
        } else accepted = await client.send(text, options.modelId, options.attachmentIds, false, undefined, { autoExecute: options.autoExecute !== false && options.requireConfirmation !== true });
        const state = client.getSnapshot(), run = confirming || cancelling || state.run?.id !== before.run?.id ? state.run : null;
        const pending = Boolean(state.pending || run && ['CREATED', 'PLANNING', 'AWAITING_CONFIRMATION', 'READY', 'EXECUTING', 'VERIFYING'].includes(run.status));
        const incomplete = state.execution?.run.id === run?.id && state.execution?.steps.some(step => step.result?.committed === true && step.result.completed === false);
        const completed = Boolean(run?.status === 'SUCCEEDED' && !incomplete), cancelled = Boolean(cancelling && run?.status === 'CANCELLED');
        const failed = run?.status === 'FAILED' || run?.status === 'PAUSED';
        const response = state.messages.length > before.messages.length ? state.messages.findLast(message => message.role === 'assistant')?.content : '';
        const result: W3DAgentCommandResult = { success: accepted && isCurrent() && !state.error && !failed && !incomplete, message: !isCurrent() ? '命令所属场景已变化，请在原任务中核对回执' : state.error || (!accepted ? '当前任务尚未完成，请先处理或停止当前任务' : incomplete ? '工程已保存，运行操作尚未完成，请查看执行回执' : cancelled ? '已停止后续三维动作，已完成的修改保留' : pending ? '三维计划已提交，请在 Agent 面板确认或继续执行' : response || (completed ? '三维计划已完成' : failed ? '三维计划未完成，请查看执行回执' : '三维命令已提交')), pending, completed, ...(cancelled ? { cancelled: true } : {}), ...(run ? { runId: run.id, status: run.status } : {}) };
        return result;
    };
}
