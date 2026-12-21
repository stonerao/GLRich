import { record, type ScreenComponent } from '@w3d/screen-core';
import { tableData } from '../model';
import { resolveBasicColumn } from './agent';
import { basicRowExpansion } from './row-expansion';
import { inferBasicLegacyRowRule, isBasicRowControlContainer, readBasicRowRule, type BasicRowRule, type BasicRowRuleKind } from './row-rule';
import { comparisonFromUserInput, type ComparisonMode } from './comparison';
import { compoundRuleFields, mapCompoundRuleFields, parseCompoundUserRule } from './compound-user-rule';

function validateRuleTarget(component: ScreenComponent, type: BasicRowRuleKind, restoring: boolean) {
    const data = tableData(component), matches = data.dimensionMetadata.filter(column => column.type === type);
    if (matches.length > 1 || !matches.length && (type === 'selection' || !basicRowExpansion(component.option.rowExpansion))) throw Error('选择列或展开列不存在或不唯一，请先核对表格');
    if (!isBasicRowControlContainer(component.option.rowControl)) throw Error('行条件包含未知配置，请先在编辑器中核对');
    const saved = record(component.option.rowControl);
    if (!restoring && Object.hasOwn(saved, type) && !readBasicRowRule(saved, type)) throw Error('行条件包含未知配置，请先在编辑器中核对');
    return { matches, saved };
}

export function prepareBasicRowRuleCommand(component: ScreenComponent, input: Record<string, unknown>, userInput = ''): { kind: BasicRowRuleKind; rule: BasicRowRule | null } {
    const { target, kind, mode, field } = input;
    const usesField = ['truthy', 'falsy', 'equal', 'not-equal'].includes(String(mode));
    if (Object.keys(input).some(key => !['target', 'kind', 'mode', 'field'].includes(key)) || typeof target !== 'string' || !target.trim() || target.trim().length > 128 || !['selection', 'expand'].includes(String(kind)) || !['convert', 'source', 'always', 'never', 'truthy', 'falsy', 'equal', 'not-equal'].includes(String(mode)) || (usesField ? typeof field !== 'string' || !field.trim() || field.trim().length > 128 : field !== undefined)) throw Error('表格行条件参数无效');
    const type = kind as BasicRowRuleKind, { matches, saved } = validateRuleTarget(component, type, mode === 'source');
    if (mode === 'source') return { kind: type, rule: null };
    if (mode === 'convert') {
        if (Object.hasOwn(saved, type)) throw Error('该行已有条件，请先恢复来源再转换');
        const rule = inferBasicLegacyRowRule(matches[0]?.[type === 'selection' ? 'disabled' : 'expandable']);
        if (!rule) throw Error('旧行条件不能确定性转换，请手动处理');
        return { kind: type, rule };
    }
    if (mode === 'always' || mode === 'never') return { kind: type, rule: { kind: 'constant', value: mode === 'always' } };
    const resolved = resolveBasicColumn(component, field as string, true);
    if (mode === 'equal' || mode === 'not-equal') return { kind: type, rule: { kind: 'field', source: 'display', field: resolved, operator: mode === 'equal' ? '===' : '!==', compare: comparisonFromUserInput(userInput, mode as ComparisonMode) } };
    return { kind: type, rule: { kind: 'field', source: 'display', field: resolved, operator: mode as 'truthy' | 'falsy' } };
}

export function prepareBasicCompoundRowRuleCommand(component: ScreenComponent, input: Record<string, unknown>, userInput: string): { kind: BasicRowRuleKind; rule: BasicRowRule } {
    if (Object.keys(input).some(key => !['target', 'kind', 'fields'].includes(key)) || typeof input.target !== 'string' || !input.target.trim() || input.target.trim().length > 128 || !['selection', 'expand'].includes(String(input.kind))) throw Error('表格组合行条件参数无效');
    const kind = input.kind as BasicRowRuleKind, fields = compoundRuleFields(input.fields);
    validateRuleTarget(component, kind, false);
    const rule = parseCompoundUserRule(userInput, kind, fields);
    return { kind, rule: mapCompoundRuleFields(rule, field => resolveBasicColumn(component, field, true)) };
}
