/**
 * 代码生成器模块入口
 * 整合所有动作代码生成器
 */

export * from './types.js';
export * from './utils.js';
export { generateDisplayActionCode } from './DisplayActionCodeGenerator.js';
export { generateAnimationActionCode } from './AnimationActionCodeGenerator.js';
export { generateMessageActionCode } from './MessageActionCodeGenerator.js';
export { generateNavigationActionCode } from './NavigationActionCodeGenerator.js';
export { generateDataActionCode } from './DataActionCodeGenerator.js';
export { generateSetValueActionCode } from './SetValueActionCodeGenerator.js';
export { generatePageLayerActionCode } from './PageLayerActionCodeGenerator.js';
export { generateComponentEventActionCode } from './ComponentEventActionCodeGenerator.js';
export { generateRemoteControlActionCode } from './RemoteControlActionCodeGenerator.js';
export { generateCustomCodeActionCode } from './CustomCodeActionCodeGenerator.js';
export { generateDelayActionCode } from './DelayActionCodeGenerator.js';
export { generateConditionCode, generateConditionCloseCode } from './ConditionCodeGenerator.js';

import type { EventConfig, CodeGeneratorContext } from './types.js';
import { generateDisplayActionCode } from './DisplayActionCodeGenerator.js';
import { generateAnimationActionCode } from './AnimationActionCodeGenerator.js';
import { generateMessageActionCode } from './MessageActionCodeGenerator.js';
import { generateNavigationActionCode, generateRouteParameters } from './NavigationActionCodeGenerator.js';
import { generateDataActionCode } from './DataActionCodeGenerator.js';
import { generateSetValueActionCode } from './SetValueActionCodeGenerator.js';
import { generatePageLayerActionCode } from './PageLayerActionCodeGenerator.js';
import { generateComponentEventActionCode } from './ComponentEventActionCodeGenerator.js';
import { generateRemoteControlActionCode } from './RemoteControlActionCodeGenerator.js';
import { generateCustomCodeActionCode } from './CustomCodeActionCodeGenerator.js';
import { generateDelayActionCode } from './DelayActionCodeGenerator.js';
import { generateConditionCode, generateConditionCloseCode } from './ConditionCodeGenerator.js';

export function generatePageStateActionCode(actionId: string, config: Record<string, any>, context: CodeGeneratorContext) {
    if (actionId === 'setSubroute') {
        const pageUid = typeof config.pageUid === 'string' ? config.pageUid.trim() : '';
        if (!pageUid) return '';
        const parameters = generateRouteParameters(config.params, context);
        return parameters.code + `${context.indent}await window.__GLRICH_RUNTIME__.setSubroute(${JSON.stringify(pageUid)}, ${parameters.value})\n`;
    }
    return generatePageLayerActionCode(config as any, context);
}

/**
 * 生成单个事件的代码块
 */
export function generateEventBlockCode(config: EventConfig, index: number): string {
    const varSuffix = `_evt${index}`;

    let code = `// ========== 事件${index + 1} ==========\n`;
    code += `// CONFIG: ${JSON.stringify(config).replace(/\n/g, ' ')}\n`;

    // 生成条件判断代码
    const { code: conditionCode, needsClose } = generateConditionCode(
        config.conditionType,
        config.customCondition,
        config.simpleConditions
    );
    code += conditionCode;

    // 添加动作执行
    if (config.action) {
        const indent = needsClose ? '  ' : '';
        code += `${indent}// 执行动作: ${config.action.name}\n`;

        const context: CodeGeneratorContext = {
            indent,
            varSuffix,
            eventIndex: index
        };

        const actionType = config.action.type;
        const actionConfig = config.actionConfig || {};
        const targetComponents = config.targetComponents || [];

        if (actionType === 'display') {
            code += generateDisplayActionCode(
                config.action.id as 'show' | 'hide' | 'toggle',
                targetComponents,
                actionConfig as any,
                context
            );
        } else if (actionType === 'animation') {
            code += generateAnimationActionCode(targetComponents, actionConfig, context);
        } else if (actionType === 'message') {
            code += generateMessageActionCode(actionConfig, context);
        } else if (actionType === 'navigation') {
            code += generateNavigationActionCode(
                config.action.id as 'jumpToInternalPage' | 'jumpToExternalUrl',
                actionConfig as any,
                context
            );
        } else if (actionType === 'data') {
            code += generateDataActionCode(targetComponents, actionConfig as any, context);
        } else if (actionType === 'setValue') {
            code += generateSetValueActionCode(targetComponents, actionConfig as any, context);
        } else if (actionType === 'pageState') {
            code += generatePageStateActionCode(config.action.id, actionConfig, context);
        } else if (actionType === 'componentEvent') {
            code += generateComponentEventActionCode(targetComponents, actionConfig as any, context);
        } else if (actionType === 'remoteControl') {
            code += generateRemoteControlActionCode(actionConfig as any, context);
        } else if (actionType === 'customCode') {
            code += generateCustomCodeActionCode(actionConfig as any, context);
        } else if (actionType === 'delay') {
            code += generateDelayActionCode(actionConfig as any, context);
        }
    }

    // 关闭条件判断
    code += generateConditionCloseCode(needsClose);
    code += `\n`;

    return code;
}

/**
 * 生成合并后的事件代码（支持同一触发器的多个事件）
 */
export function generateMergedEventCode(_trigger: string, configs: EventConfig[]): string {
    // 注意：不要添加 async function，因为 useLifeHandler 会处理
    let code = `// 图形化配置 - 共${configs.length}个事件\n`;

    // 合并所有事件的代码
    configs.forEach((config, index) => {
        code += generateEventBlockCode(config, index);
    });

    return code;
}
