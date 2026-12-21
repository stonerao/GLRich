import { basicRowRule, type BasicRowComparison, type BasicRowRule } from './row-rule';
import { parseBasicComparisonValue } from './comparison';

export type RuleMode = 'source' | 'always' | 'never' | 'truthy' | 'falsy' | BasicRowComparison | 'all' | 'any' | 'not';
export interface RuleDraft { id: string; mode: RuleMode; source: 'original' | 'display'; field: string; comparison: string; children: RuleDraft[] }
export interface RuleField { key: string; title: string; available: boolean }

export function createRuleDraft(rule: BasicRowRule | null, id: () => string): RuleDraft {
    const draft: RuleDraft = { id: id(), mode: 'source', source: 'display', field: '', comparison: '', children: [] };
    if (!rule) return draft;
    if (rule.kind === 'constant') return { ...draft, mode: rule.value ? 'always' : 'never' };
    if (rule.kind === 'field') return { ...draft, mode: rule.operator, source: rule.source, field: rule.field, comparison: 'compare' in rule ? JSON.stringify(rule.compare) : '' };
    if (rule.kind === 'not') return { ...draft, mode: 'not', children: [createRuleDraft(rule.rule, id)] };
    return { ...draft, mode: rule.kind, children: rule.rules.map(child => createRuleDraft(child, id)) };
}

export function changeRuleMode(draft: RuleDraft, mode: RuleMode, id: () => string): RuleDraft {
    if (!['all', 'any', 'not'].includes(mode)) return { ...draft, mode };
    const needed = mode === 'not' ? 1 : 2, children = [...draft.children];
    if (!children.length && !['source', 'all', 'any', 'not'].includes(draft.mode)) children.push({ ...draft, id: id(), children: [] });
    while (children.length < needed) children.push({ ...createRuleDraft(null, id), mode: 'truthy' });
    return { ...draft, mode, children };
}

export function compileRuleDraft(draft: RuleDraft, fields: RuleField[]): BasicRowRule | null {
    const compile = (node: RuleDraft): BasicRowRule => {
        if (node.mode === 'source') throw Error('子条件需要选择判断方式。');
        if (node.mode === 'always' || node.mode === 'never') return { kind: 'constant', value: node.mode === 'always' };
        if (node.mode === 'all' || node.mode === 'any') return { kind: node.mode, rules: node.children.map(compile) };
        if (node.mode === 'not') return { kind: 'not', rule: compile(node.children[0]) };
        if (!node.field || node.source === 'display' && !fields.some(item => item.key === node.field && item.available)) throw Error('请选择当前可用的数据字段，或填写原始字段名称。');
        if (node.mode === 'truthy' || node.mode === 'falsy') return { kind: 'field', source: node.source, field: node.field, operator: node.mode };
        return { kind: 'field', source: node.source, field: node.field, operator: node.mode, compare: parseBasicComparisonValue(node.comparison) };
    };
    if (draft.mode === 'source') return null;
    const rule = basicRowRule(compile(draft));
    if (!rule) throw Error('条件层级或数量超出可保存范围，请简化条件。');
    return rule;
}
