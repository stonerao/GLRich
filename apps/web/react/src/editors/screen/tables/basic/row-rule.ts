import { legacyDirectField, legacyLiteral, parseBasicLegacyExpression, type LegacyLiteral } from './legacy-render-migration.ts';

export type BasicRowRuleKind = 'selection' | 'expand';
export type BasicRowComparison = '===' | '!==' | '<' | '<=' | '>' | '>=';
export type BasicRowRule = { kind: 'constant'; value: boolean } | {
    kind: 'field'; source: 'original' | 'display'; field: string;
} & ({ operator: 'truthy' | 'falsy' } | { operator: BasicRowComparison; compare: LegacyLiteral }) |
    { kind: 'all'; rules: BasicRowRule[] } | { kind: 'any'; rules: BasicRowRule[] } | { kind: 'not'; rule: BasicRowRule };

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const scalar = (value: unknown): value is LegacyLiteral => value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value);
export const isBasicRowControlContainer = (value: unknown) => value == null || typeof value === 'object' && !Array.isArray(value) && !(JSON as typeof JSON & { isRawJSON?: (item: unknown) => boolean }).isRawJSON?.(value);

const comparisons: BasicRowComparison[] = ['===', '!==', '<', '<=', '>', '>='];
const reverse: Record<BasicRowComparison, BasicRowComparison> = { '===': '===', '!==': '!==', '<': '>', '<=': '>=', '>': '<', '>=': '<=' };
const maxDepth = 8, maxNodes = 64, maxChildren = 16;

export function basicRowRule(value: unknown): BasicRowRule | null {
    const budget = { remaining: maxNodes };
    const read = (input: unknown, depth: number): BasicRowRule | null => {
        if (depth > maxDepth || --budget.remaining < 0) return null;
        const rule = object(input), keys = Object.keys(rule);
        if (rule.kind === 'constant' && typeof rule.value === 'boolean' && keys.every(key => ['kind', 'value'].includes(key))) return { kind: 'constant', value: rule.value };
        if ((rule.kind === 'all' || rule.kind === 'any') && keys.every(key => ['kind', 'rules'].includes(key)) && Array.isArray(rule.rules) && rule.rules.length >= 2 && rule.rules.length <= maxChildren) {
            const rules = Array.from(rule.rules, item => read(item, depth + 1));
            return rules.every((item): item is BasicRowRule => item !== null) ? { kind: rule.kind, rules } : null;
        }
        if (rule.kind === 'not' && keys.every(key => ['kind', 'rule'].includes(key))) { const child = read(rule.rule, depth + 1); return child ? { kind: 'not', rule: child } : null; }
        if (rule.kind !== 'field' || !['original', 'display'].includes(String(rule.source)) || typeof rule.field !== 'string' || !['truthy', 'falsy', ...comparisons].includes(String(rule.operator))) return null;
        const base = { kind: 'field' as const, source: rule.source as 'original' | 'display', field: rule.field };
        if ((rule.operator === 'truthy' || rule.operator === 'falsy') && keys.every(key => ['kind', 'source', 'field', 'operator'].includes(key))) return { ...base, operator: rule.operator };
        if (comparisons.includes(rule.operator as BasicRowComparison) && Object.hasOwn(rule, 'compare') && scalar(rule.compare) && keys.every(key => ['kind', 'source', 'field', 'operator', 'compare'].includes(key))) return { ...base, operator: rule.operator as BasicRowComparison, compare: rule.compare };
        return null;
    };
    return read(value, 0);
}

export function inferBasicLegacyRowRule(value: unknown): BasicRowRule | null {
    const parsed = parseBasicLegacyExpression(value);
    if (!parsed) return null;
    const { expression, parameter } = parsed;
    const infer = (expression: Record<string, unknown>, depth: number): BasicRowRule | null => {
        if (depth > maxDepth) return null;
        const constant = legacyLiteral(expression);
        if (constant) return { kind: 'constant', value: Boolean(constant.value) };
        const field = legacyDirectField(expression, parameter);
        if (field !== null) return { kind: 'field', source: 'original', field, operator: 'truthy' };
        if (expression.type === 'LogicalExpression' && (expression.operator === '&&' || expression.operator === '||')) {
            const left = infer(object(expression.left), depth + 1), right = infer(object(expression.right), depth + 1);
            return left && right ? { kind: expression.operator === '&&' ? 'all' : 'any', rules: [left, right] } : null;
        }
        if (expression.type === 'UnaryExpression' && expression.operator === '!') {
            const name = legacyDirectField(expression.argument, parameter);
            if (name !== null) return { kind: 'field', source: 'original', field: name, operator: 'falsy' };
            const child = infer(object(expression.argument), depth + 1);
            return child ? { kind: 'not', rule: child } : null;
        }
        if (expression.type === 'BinaryExpression' && comparisons.includes(expression.operator as BasicRowComparison)) {
            const left = legacyDirectField(expression.left, parameter), right = legacyLiteral(expression.right);
            const rightField = legacyDirectField(expression.right, parameter), leftValue = legacyLiteral(expression.left);
            const name = left !== null && right ? left : rightField !== null && leftValue ? rightField : null;
            const literal = left !== null && right ? right : rightField !== null && leftValue ? leftValue : null;
            if (name !== null && literal) return { kind: 'field', source: 'original', field: name, operator: left !== null && right ? expression.operator as BasicRowComparison : reverse[expression.operator as BasicRowComparison], compare: literal.value };
        }
        return null;
    };
    return basicRowRule(infer(expression, 0));
}

export function readBasicRowRule(value: unknown, kind: BasicRowRuleKind) {
    const rules = object(value);
    return Object.hasOwn(rules, kind) ? basicRowRule(rules[kind]) : null;
}

export function setBasicRowRule(option: Record<string, unknown>, kind: BasicRowRuleKind, rule: BasicRowRule | null) {
    if (!isBasicRowControlContainer(option.rowControl)) throw Error('行条件包含未知配置，请先核对原始数据');
    const rules = { ...object(option.rowControl) };
    if (rule) rules[kind] = rule; else delete rules[kind];
    if (Object.keys(rules).length) option.rowControl = rules; else delete option.rowControl;
}

export function basicDisplayRuleFields(rule: BasicRowRule | null): string[] {
    if (!rule || rule.kind === 'constant') return [];
    if (rule.kind === 'field') return rule.source === 'display' ? [rule.field] : [];
    if (rule.kind === 'not') return basicDisplayRuleFields(rule.rule);
    return rule.rules.flatMap(basicDisplayRuleFields);
}

export function evaluateBasicRowRule(rule: BasicRowRule, original: Record<string, unknown>, display: Record<string, unknown>, readDisplay: (row: unknown, field: string) => unknown): boolean {
    if (rule.kind === 'constant') return rule.value;
    if (rule.kind === 'all') return rule.rules.every(child => evaluateBasicRowRule(child, original, display, readDisplay));
    if (rule.kind === 'any') return rule.rules.some(child => evaluateBasicRowRule(child, original, display, readDisplay));
    if (rule.kind === 'not') return !evaluateBasicRowRule(rule.rule, original, display, readDisplay);
    const value = rule.source === 'original' ? original[rule.field] : readDisplay(display, rule.field);
    if (!('compare' in rule)) return rule.operator === 'truthy' ? Boolean(value) : !value;
    if (rule.operator === '===') return value === rule.compare;
    if (rule.operator === '!==') return value !== rule.compare;
    // 类型断言不转换值，保留旧 JavaScript 关系比较的强制转换行为。
    if (rule.operator === '<') return (value as number) < (rule.compare as number);
    if (rule.operator === '<=') return (value as number) <= (rule.compare as number);
    if (rule.operator === '>') return (value as number) > (rule.compare as number);
    return (value as number) >= (rule.compare as number);
}
