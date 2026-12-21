/**
 * 条件代码生成器
 * 从 VisualEventConfig/index.vue 中提取，保持原有逻辑不变
 */

import type { SimpleCondition } from './types.js';

export function blueprintVariableExpression(name: string) {
    const ref = JSON.stringify({ scope: 'page', name });
    return `((value) => value === undefined ? window.__GLRICH_RUNTIME__?.getVariable?.(${JSON.stringify(name)}) : value)(window.__GLRICH_VARIABLE_RUNTIME__?.getValue?.(${ref}))`;
}

function generateValueExpression(
    sourceType: SimpleCondition['leftType'],
    value: SimpleCondition['leftValue'],
    eventVarName = 'mouseEvent'
): string {
    if (sourceType === 'static') return JSON.stringify(value === undefined ? '' : value);
    const sourceValue = String(value ?? '');
    if (sourceType === 'event') {
        return `${eventVarName}?.${sourceValue}`;
    }

    if (sourceType === 'component') {
        const [componentId, ...pathParts] = sourceValue.split(':');
        const propertyPath = pathParts.join(':');
        const componentExpr = `chartEditStore.findComponentById?.(${JSON.stringify(componentId)})?.component`;
        return propertyPath ? `${componentExpr}?.${propertyPath}` : componentExpr;
    }

    if (sourceType === 'pageParam') {
        return `((new URLSearchParams(window.location.search)).get(${JSON.stringify(sourceValue)}) ?? (chartEditStore?.getEditCanvasConfig?.pageParams || []).find(p => p.key === ${JSON.stringify(sourceValue)})?.defaultValue)`;
    }

    if (sourceType === 'variable') {
        return blueprintVariableExpression(sourceValue);
    }

    if (sourceType === 'expression') {
        return `(() => { try { const variables = {}; (chartEditStore?.getEditCanvasConfig?.variables || []).forEach(v => { const key = v?.ref?.name || v?.name; if (key) variables[key] = window.__GLRICH_VARIABLE_RUNTIME__?.getValue?.({ scope: 'page', name: key }) ?? v?.value }); const pageParams = {}; (chartEditStore?.getEditCanvasConfig?.pageParams || []).forEach(p => { if (p?.key) pageParams[p.key] = new URLSearchParams(window.location.search).get(p.key) ?? p.defaultValue }); return new Function('event', 'variables', 'pageParams', 'components', 'return (' + ${JSON.stringify(sourceValue)} + ')')(${eventVarName}, variables, pageParams, chartEditStore?.getComponentList || []) } catch(e) { console.warn('[条件] 表达式执行失败', e); return undefined } })()`;
    }

    return JSON.stringify(sourceValue);
}

/**
 * 生成条件表达式
 */
function generateConditionExpression(condition: SimpleCondition, eventVarName = 'mouseEvent'): string {
    const leftExpr = generateValueExpression(condition.leftType, condition.leftValue, eventVarName);
    const rightExpr = generateValueExpression(condition.rightType, condition.rightValue, eventVarName);

    if (condition.comparisonMode === 'typed') {
        if (condition.operator === 'includes') {
            return `((left, right) => typeof left === 'string' && typeof right === 'string' && left.includes(right))(${leftExpr}, ${rightExpr})`;
        }
        if (['>', '<', '>=', '<='].includes(condition.operator)) {
            return `((left, right) => typeof left === 'number' && typeof right === 'number' && left ${condition.operator} right)(${leftExpr}, ${rightExpr})`;
        }
    }

    // 处理 includes 操作符
    if (condition.operator === 'includes') {
        return `String(${leftExpr}).includes(String(${rightExpr}))`;
    }

    return `${leftExpr} ${condition.operator} ${rightExpr}`;
}

/**
 * 生成条件判断代码
 * @returns { code: string, needsClose: boolean } 生成的代码和是否需要关闭大括号
 */
export function generateConditionCode(
    conditionType: 'none' | 'simple' | 'custom',
    customCondition?: string,
    simpleConditions?: SimpleCondition[],
    eventVarName = 'mouseEvent'
): { code: string; needsClose: boolean } {
    let code = '';
    let needsClose = false;

    if (conditionType === 'custom' && customCondition) {
        code += `// 自定义条件\n`;
        code += `if (${customCondition}) {\n`;
        needsClose = true;
    } else if (conditionType === 'simple' && simpleConditions && simpleConditions.length > 0) {
        code += `// 简单条件\n`;
        const conditions = simpleConditions.map((c) => generateConditionExpression(c, eventVarName)).join(' && ');
        code += `if (${conditions}) {\n`;
        needsClose = true;
    }

    return { code, needsClose };
}

/**
 * 生成条件关闭代码
 */
export function generateConditionCloseCode(needsClose: boolean): string {
    return needsClose ? `}\n` : '';
}
