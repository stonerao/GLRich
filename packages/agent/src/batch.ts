import { W3D_ACTION_PROTOCOL_VERSION, normalizeAIAction, normalizeW3DActionEnvelope } from '@w3d/contracts';
import type { W3DActionResult } from './index.js';

export async function executeW3DActionBatch(
    actions: readonly unknown[],
    execute: (action: unknown) => W3DActionResult | Promise<W3DActionResult>,
    { continueOnError = false, isCurrent = () => true }: { continueOnError?: boolean; isCurrent?: () => boolean } = {}
) {
    const results: Array<W3DActionResult & { action: string; params: Record<string, unknown> }> = [];
    if (!Array.isArray(actions) || !actions.length) {
        return {
            success: false,
            stale: false,
            message: '无有效操作',
            data: results,
            executed: 0,
            remaining: 0,
            failed: 0,
            protocolVersion: W3D_ACTION_PROTOCOL_VERSION
        };
    }
    const queue = actions.map((action) => {
        const envelope = normalizeW3DActionEnvelope(action);
        return envelope ? normalizeAIAction(envelope) : action;
    });
    for (const action of queue) {
        if (!isCurrent()) break;
        let result: W3DActionResult;
        try {
            result = await execute(action);
        } catch (error) {
            result = { success: false, message: error instanceof Error ? error.message : String(error) };
        }
        results.push({ ...result, action: action?.type ?? '', params: action?.params ?? {} });
        if (!result.success && !continueOnError) break;
    }
    const stale = !isCurrent();
    const succeeded = results.filter((result) => result.success).length;
    const failed = results.length - succeeded;
    const remaining = queue.length - results.length;
    return {
        success: !stale && succeeded === queue.length,
        stale,
        message: `已执行 ${results.length} 个操作，成功 ${succeeded} 个${stale ? '；上下文已变化，批次停止' : remaining ? '；失败后已停止后续动作' : ''}`,
        data: results,
        executed: results.length,
        remaining,
        failed,
        protocolVersion: W3D_ACTION_PROTOCOL_VERSION
    };
}
