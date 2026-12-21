/**
 * 延迟执行动作代码生成器
 */

import type { CodeGeneratorContext, DelayActionConfig } from './types.js';

function normalizeDelayMs(config: DelayActionConfig) {
    const duration = Math.max(0, Number(config.duration || 0));
    return Math.round(duration * 1000);
}

export function generateDelayActionCode(actionConfig: DelayActionConfig, context: CodeGeneratorContext): string {
    const { indent, eventIndex } = context;
    const delayMs = normalizeDelayMs(actionConfig);

    let code = `${indent}// 延迟执行\n`;
    if (delayMs <= 0) {
        code += `${indent}// 事件${eventIndex + 1} 未配置有效延迟时间，跳过等待\n`;
        return code;
    }

    code += `${indent}await new Promise(resolve => setTimeout(resolve, ${delayMs}))\n`;
    return code;
}
