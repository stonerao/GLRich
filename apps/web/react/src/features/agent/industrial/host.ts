import type { ScreenComponent } from '@w3d/screen-core';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { buildRuntimeAgentRequest, runtimeAgentContextState, type RuntimeAgentContext } from './context';
import type { IndustrialRuntimeRegistry } from './runtime';

const businessWrites = new Set(['create_task', 'advance_task', 'update_alarm', 'recover_signal', 'save_inspection_record']);
export const runtimeQuickActions = [
    { label: '当前状态', input: '读取当前页面的运行状态和可用工作台，不修改任何配置或业务记录。' },
    { label: '查询对象', input: '查询当前视野内的对象，并按分类汇总，只读取一批。' },
    { label: '可用操作', input: '列出当前场景可用的运行与业务操作及限制。' }
];
export function createRuntimePreviewAgentHost(context: RuntimeAgentContext, registry: IndustrialRuntimeRegistry, components: () => ScreenComponent[], label: string): AgentHost {
    const requireContext = () => {
        if (runtimeAgentContextState(context) !== 'ready') throw Error('运行场景来源或会话尚未就绪，请等待恢复或重新选择场景');
        context.components = components(); return context;
    };
    return {
        key: 'industrial:' + context.executionKey, projectId: context.projectId, label, runtimeOnly: true, conversationKey: 'industrial:' + context.cacheKey, shortcuts: runtimeQuickActions,
        request: input => buildRuntimeAgentRequest(input, requireContext()),
        execute: async (call, run, signal) => {
            signal.throwIfAborted(); const value = requireContext();
            const scope = value.scope || 'CHART';
            if (call.runId !== run.id || !run.runtimeOnly || run.runtimeContextKey !== value.executionKey || run.projectId !== value.projectId || (run.pageUid || '') !== value.pageUid || run.scope !== scope) throw Error('任务与当前运行场景身份不一致，请重新生成计划');
            const prefix = scope.toLowerCase() + '.industrial_', match = call.toolName.startsWith(prefix) ? call.toolName.slice(prefix.length) : '';
            if (!match) throw Error('运行预览只允许工业运行工具，不能修改页面工程');
            if (call.executionTarget !== 'client' || call.riskLevel !== (businessWrites.has(match) ? 'WRITE' : 'READ')) throw Error('工业工具权限与当前操作不匹配');
            if (call.input.sceneRef) {
                const target = registry.resolveIndustrialRuntime({ sceneRef: String(call.input.sceneRef), pageUid: value.pageUid }, value.projectId, value.pageUid);
                if (target.host.id !== value.sceneRef) throw Error('工具指定了其它场景，请先切换场景助手');
            }
            const receipt = await registry.executeIndustrialClientTool({ ...call, input: { ...call.input, sceneRef: value.sceneRef, ...(value.pageUid ? { pageUid: value.pageUid } : {}) } }, { projectId: value.projectId, pageUid: value.pageUid, userInput: run.input, signal });
            if (!receipt) throw Error('工业工具未完成执行'); return receipt;
        },
        finishRun: registry.runs.finishIndustrialAgentRun, stopRun: registry.runs.stopIndustrialAgentRun,
        runtime: { subscribe: registry.status.subscribe, getSnapshot: registry.status.getSnapshot, confirmGesture: registry.gestures.confirmIndustrialGesture, stop: registry.stopRuns }
    };
}
