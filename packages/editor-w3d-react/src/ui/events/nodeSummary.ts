import type { W3DComponent, W3DProject } from '../../core/index.js';
import { eventChoices } from './eventChoices.js';
import { normalizeEventTargetFilter, type EventNode } from './graph.js';
import { conditionOperators } from './references.js';
import { eventTargetSummary, type TargetRow } from './targetTree.js';

export function eventNodeSummary(node: EventNode, component: W3DComponent, project: W3DProject, targets: TargetRow[] = []): string {
    const data = node.data;
    if (node.type === 'root') return String(data.label || '组件');
    if (node.type === 'trigger') {
        const type = String(data.eventType || '');
        const label = eventChoices(component.type).find(item => item.value === type)?.label || type || '事件入口';
        const filter = normalizeEventTargetFilter(component.type, type, data.targetFilter);
        return filter ? `${label} · ${eventTargetSummary(filter, targets)}` : label;
    }
    if (node.type === 'condition') {
        const count = Array.isArray(data.conditionInputs) ? data.conditionInputs.length : 0;
        const suffix = count ? ` / ${count} 个输入` : '';
        if (data.conditionMode === 'compare') {
            const operator = conditionOperators.find(item => item.value === data.operator)?.label || '比较';
            const left = String(data.leftExpression ?? '') || '左值';
            const right = String(data.rightExpression ?? '') || '右值';
            return `${left} ${operator} ${right}${suffix}`;
        }
        if (data.conditionMode === 'code') return `脚本判断通过后继续${suffix}`;
        return `${String(data.expression ?? '') || 'true'}${suffix}`;
    }
    if (node.type === 'method') {
        const target = project.components.find(item => item.id === data.targetComponentId);
        return `${target?.name || '未选择组件'} / ${data.methodName || '未选择方法'}`;
    }
    if (node.type === 'variable') return `${data.variableName || '未选择变量'} = ${String(data.valueExpression ?? '') || 'undefined'}`;
    if (node.type === 'code') return String(data.code || '').trim() ? '已配置自定义脚本' : '未配置自定义脚本';
    return '';
}
