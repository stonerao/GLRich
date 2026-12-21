import { parse } from 'acorn';
import { inferBasicLegacyElement, readBasicLegacyElement, type BasicAutomaticNode } from './legacy-element-migration.ts';

export type LegacyLiteral = string | number | boolean | null;
type Literal = LegacyLiteral;
type FixedField = { field: string; digits: number };
type TemplatePart = string | { field: string } | FixedField;
type FieldPredicate = { field: string } &
    ({ operator: 'truthy' } | { operator: 'falsy' } | { operator: '===' | '!=='; compare: Literal });
type ConditionalRender = { kind: 'condition'; whenTrue: Literal; whenFalse: Literal } & FieldPredicate;
export type BasicAutomaticValue = { kind: 'field'; field: string } | { kind: 'fixed'; field: string; digits: number } | { kind: 'literal'; value: Literal } | { kind: 'fallback'; field: string; operator: '||' | '??'; value: Literal } | { kind: 'template'; parts: TemplatePart[] } | ConditionalRender;
type RenderLeaf = BasicAutomaticValue | BasicAutomaticNode;
export type BasicAutomaticRender = RenderLeaf | { kind: 'branch'; test: FieldPredicate; whenTrue: BasicAutomaticRender; whenFalse: BasicAutomaticRender };

const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const isLiteral = (value: unknown): value is Literal => value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value);
export const legacyLiteral = (value: unknown): { value: Literal } | null => {
    const expression = object(value);
    if (expression.type === 'Literal') {
        const result = expression.value;
        if (isLiteral(result)) return { value: result };
    }
    if (expression.type === 'TemplateLiteral' && list(expression.expressions).length === 0) {
        const result = object(object(list(expression.quasis)[0]).value).cooked;
        if (typeof result === 'string') return { value: result };
    }
    const operand = object(expression.argument);
    if (expression.type === 'UnaryExpression' && (expression.operator === '-' || expression.operator === '+') && operand.type === 'Literal' && typeof operand.value === 'number' && Number.isFinite(operand.value)) {
        const result = expression.operator === '-' ? -operand.value : operand.value;
        if (!Object.is(result, -0)) return { value: result };
    }
    return null;
};
export const legacyDirectField = (value: unknown, parameter: unknown): string | null => {
    const expression = object(value);
    if (expression.type !== 'MemberExpression' || expression.optional || !parameter || object(expression.object).type !== 'Identifier' || object(expression.object).name !== parameter) return null;
    const property = object(expression.property), field = expression.computed ? property.type === 'Literal' ? property.value : undefined : property.type === 'Identifier' ? property.name : undefined;
    return typeof field === 'string' ? field : null;
};
const fixedDigits = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
const legacyFixedField = (value: unknown, parameter: unknown): FixedField | null => {
    const expression = object(value), callee = object(expression.callee), property = object(callee.property), args = list(expression.arguments);
    const name = callee.computed ? property.type === 'Literal' ? property.value : undefined : property.type === 'Identifier' ? property.name : undefined;
    if (expression.type !== 'CallExpression' || expression.optional || callee.type !== 'MemberExpression' || callee.optional || name !== 'toFixed' || args.length > 1) return null;
    const field = legacyDirectField(callee.object, parameter), digits = args.length ? legacyLiteral(args[0])?.value : 0;
    return field !== null && fixedDigits(digits) ? { field, digits } : null;
};
const formatFixed = (value: unknown, digits: number) => {
    if (typeof value !== 'number') throw new TypeError('定点格式需要数值');
    return value.toFixed(digits);
};
const validTemplateParts = (value: unknown): value is TemplatePart[] => {
    if (!Array.isArray(value) || value.length < 3 || value.length % 2 === 0) return false;
    for (let index = 0; index < value.length; index++) {
        if (!Object.hasOwn(value, index)) return false;
        const part = value[index];
        if (index % 2 === 0) { if (typeof part !== 'string') return false; }
        else {
            const field = object(part);
            if (!Object.hasOwn(field, 'field') || typeof field.field !== 'string') return false;
            if (Object.hasOwn(field, 'digits') ? Object.keys(field).length !== 2 || !fixedDigits(field.digits) : Object.keys(field).length !== 1) return false;
        }
    }
    return true;
};

function lowerLegacyReturn(statement: unknown, continuation: Record<string, unknown> | null, depth = 0): Record<string, unknown> | null {
    if (depth > 32) return null;
    const node = object(statement);
    if (node.type === 'ReturnStatement') {
        const expression = object(node.argument);
        return expression.type ? expression : null;
    }
    if (node.type === 'IfStatement') {
        const consequent = lowerLegacyReturn(node.consequent, continuation, depth + 1);
        const alternate = node.alternate ? lowerLegacyReturn(node.alternate, continuation, depth + 1) : continuation;
        return consequent && alternate ? { type: 'ConditionalExpression', test: node.test, consequent, alternate } : null;
    }
    if (node.type !== 'BlockStatement') return null;
    // 从块末尾向前归约，缺少 else 的分支沿用后续的返回值。
    const statements = list(node.body);
    let result = continuation;
    for (let index = statements.length - 1; index >= 0; index--) {
        result = lowerLegacyReturn(statements[index], result, depth + 1);
        if (!result) return null;
    }
    return result;
}

export function parseBasicLegacyExpression(value: unknown, conditionalReturns = false): { expression: Record<string, unknown>; parameter: unknown; parameters: string[]; shadowed: string[] } | null {
    const source = typeof value === 'function' ? Function.prototype.toString.call(value) : typeof value === 'string' ? value.trim() : '';
    if (!source || source.length > 16384) return null;
    let program: unknown, method = false;
    try { program = parse('(' + source + '\n)', { ecmaVersion: 'latest', sourceType: 'script' }); }
    catch {
        try { program = parse('({' + source + '\n})', { ecmaVersion: 'latest', sourceType: 'script' }); method = true; } catch { return null; }
    }
    const statements = list(object(program).body), statement = object(statements[0]), outer = object(statement.expression);
    if (statements.length !== 1 || statement.type !== 'ExpressionStatement') return null;
    const entries = method && outer.type === 'ObjectExpression' ? list(outer.properties) : [], property = object(entries[0]);
    if (method && (entries.length !== 1 || property.type !== 'Property' || property.kind !== 'init' || !property.method || property.computed)) return null;
    const fn = method ? object(property.value) : outer;
    if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(String(fn.type)) || fn.async || fn.generator) return null;
    const params = list(fn.params).map(object);
    if (params.length > 2 || params.some(param => param.type !== 'Identifier') || params.length === 2 && params[0].name === params[1].name) return null;
    const body = object(fn.body);
    let expression: Record<string, unknown> | null = body;
    if (body.type === 'BlockStatement') {
        const inner = list(body.body);
        if (conditionalReturns) expression = lowerLegacyReturn(body, null);
        else if (inner.length === 1 && object(inner[0]).type === 'ReturnStatement') expression = object(object(inner[0]).argument);
        else return null;
    }
    if (!expression) return null;
    const parameters = params.map(param => String(param.name));
    return { expression, parameter: params[0]?.name, parameters, shadowed: [...parameters, ...(object(fn.id).name ? [String(object(fn.id).name)] : [])] };
}

function inferFieldPredicate(value: unknown, parameter: unknown): FieldPredicate | null {
    const test = object(value), direct = legacyDirectField(test, parameter);
    if (direct !== null) return { field: direct, operator: 'truthy' };
    if (test.type === 'UnaryExpression' && test.operator === '!') {
        const field = legacyDirectField(test.argument, parameter);
        if (field !== null) return { field, operator: 'falsy' };
    }
    if (test.type === 'BinaryExpression' && (test.operator === '===' || test.operator === '!==')) {
        const field = legacyDirectField(test.left, parameter), compare = legacyLiteral(test.right);
        if (field !== null && compare) return { field, operator: test.operator, compare: compare.value };
        const reverseField = legacyDirectField(test.right, parameter), reverseCompare = legacyLiteral(test.left);
        if (reverseField !== null && reverseCompare) return { field: reverseField, operator: test.operator, compare: reverseCompare.value };
    }
    return null;
}

// 只识别可静态表达的单一返回值；其余作者代码保持原样并交由人工核对。
function inferBasicLegacyValue(expression: Record<string, unknown>, parameter: unknown): BasicAutomaticValue | null {
    const constant = legacyLiteral(expression);
    if (constant) return { kind: 'literal', ...constant };
    const field = legacyDirectField(expression, parameter);
    if (field !== null) return { kind: 'field', field };
    const fixed = legacyFixedField(expression, parameter);
    if (fixed) return { kind: 'fixed', ...fixed };
    if (expression.type === 'BinaryExpression' && expression.operator === '+') {
        const left = legacyFixedField(expression.left, parameter), right = legacyFixedField(expression.right, parameter);
        const leftLiteral = legacyLiteral(expression.left), rightLiteral = legacyLiteral(expression.right);
        if (left && right) return { kind: 'template', parts: ['', left, '', right, ''] };
        if (left && rightLiteral) return { kind: 'template', parts: ['', left, String(rightLiteral.value)] };
        if (right && leftLiteral) return { kind: 'template', parts: [String(leftLiteral.value), right, ''] };
    }
    if (expression.type === 'LogicalExpression' && (expression.operator === '||' || expression.operator === '??')) {
        const field = legacyDirectField(expression.left, parameter), fallback = legacyLiteral(expression.right);
        if (field !== null && fallback) return { kind: 'fallback', field, operator: expression.operator, value: fallback.value };
    }
    if (expression.type === 'ConditionalExpression') {
        const whenTrue = legacyLiteral(expression.consequent), whenFalse = legacyLiteral(expression.alternate);
        const test = inferFieldPredicate(expression.test, parameter);
        if (whenTrue && whenFalse && test) return { kind: 'condition', ...test, whenTrue: whenTrue.value, whenFalse: whenFalse.value };
    }
    if (expression.type === 'TemplateLiteral') {
        const expressions = list(expression.expressions), quasis = list(expression.quasis), initial = object(object(quasis[0]).value).cooked;
        if (typeof initial !== 'string' || quasis.length !== expressions.length + 1) return null;
        const parts: TemplatePart[] = [initial];
        for (let index = 0; index < expressions.length; index++) {
            const next = object(object(quasis[index + 1]).value).cooked, field = legacyDirectField(expressions[index], parameter), fixed = legacyFixedField(expressions[index], parameter);
            if (typeof next !== 'string') return null;
            if (field !== null) parts.push({ field }, next);
            else if (fixed) parts.push(fixed, next);
            else {
                const value = legacyLiteral(expressions[index]);
                if (!value) return null;
                parts[parts.length - 1] = String(parts[parts.length - 1]) + `${value.value}` + next;
            }
        }
        return parts.length === 1 ? { kind: 'literal', value: parts[0] as string } : { kind: 'template', parts };
    }
    return null;
}

export function inferBasicLegacyRender(value: unknown): BasicAutomaticRender | null {
    const parsed = parseBasicLegacyExpression(value, typeof value === 'string');
    if (!parsed) return null;
    const { expression, parameter, shadowed } = parsed;
    if (typeof value === 'function') {
        const result = inferBasicLegacyValue(expression, parameter);
        // 活函数可能调用数据对象自定义的 toFixed，继续交给原函数处理。
        if (result?.kind === 'fixed' || result?.kind === 'template' && result.parts.some(part => typeof part !== 'string' && 'digits' in part)) return null;
        return result;
    }
    let remaining = 128;
    const infer = (node: Record<string, unknown>, depth: number): BasicAutomaticRender | null => {
        if (--remaining < 0 || depth > 16) return null;
        const scalar = inferBasicLegacyValue(node, parameter);
        if (scalar) return scalar;
        if (node.type !== 'ConditionalExpression') return shadowed.includes('h') ? null
            : inferBasicLegacyElement(node, parameter, inferBasicLegacyValue, !shadowed.includes('String'), shadowed);
        const test = inferFieldPredicate(node.test, parameter);
        if (!test) return null;
        const whenTrue = infer(object(node.consequent), depth + 1);
        const whenFalse = infer(object(node.alternate), depth + 1);
        return whenTrue && whenFalse ? { kind: 'branch', test, whenTrue, whenFalse } : null;
    };
    return infer(expression, 0);
}

function matchesFieldPredicate(test: FieldPredicate, value: unknown) {
    if (test.operator === 'truthy') return Boolean(value);
    if (test.operator === 'falsy') return !value;
    return test.operator === '===' ? value === test.compare : value !== test.compare;
}

export function selectBasicLegacyRender(render: BasicAutomaticRender, row: Record<string, unknown>): RenderLeaf {
    let current = render;
    while (current.kind === 'branch') current = matchesFieldPredicate(current.test, row[current.test.field]) ? current.whenTrue : current.whenFalse;
    return current;
}

export function resolveBasicAutomaticRender(render: BasicAutomaticValue, row: Record<string, unknown>): unknown {
    if (render.kind === 'literal') return render.value;
    if (render.kind === 'template') return render.parts.map(part => typeof part === 'string' ? part : 'digits' in part ? formatFixed(row[part.field], part.digits) : `${row[part.field]}`).join('');
    const value = row[render.field];
    if (render.kind === 'field') return value;
    if (render.kind === 'fixed') return formatFixed(value, render.digits);
    if (render.kind === 'condition') return matchesFieldPredicate(render, value) ? render.whenTrue : render.whenFalse;
    return render.operator === '||' ? value || render.value : value ?? render.value;
}

function readBasicLegacyValue(value: unknown): BasicAutomaticValue | null {
    const item = object(value);
    const constant = item.value, valid = (key: string) => Object.hasOwn(item, key) && isLiteral(item[key]);
    if (item.kind === 'field' && typeof item.field === 'string') return { kind: 'field', field: item.field };
    if (item.kind === 'fixed' && typeof item.field === 'string' && fixedDigits(item.digits) && Object.keys(item).every(key => ['kind', 'field', 'digits'].includes(key))) return { kind: 'fixed', field: item.field, digits: item.digits };
    if (item.kind === 'literal' && valid('value')) return { kind: 'literal', value: constant as Literal };
    if (item.kind === 'fallback' && typeof item.field === 'string' && (item.operator === '||' || item.operator === '??') && valid('value')) return { kind: 'fallback', field: item.field, operator: item.operator, value: constant as Literal };
    if (item.kind === 'template' && validTemplateParts(item.parts)) return { kind: 'template', parts: item.parts.map(part => typeof part === 'string' ? part : 'digits' in part ? { field: part.field, digits: part.digits } : { field: part.field }) };
    if (item.kind === 'condition' && typeof item.field === 'string' && valid('whenTrue') && valid('whenFalse')) {
        const outputs = { kind: 'condition' as const, field: item.field, whenTrue: item.whenTrue as Literal, whenFalse: item.whenFalse as Literal };
        if (item.operator === 'truthy' || item.operator === 'falsy') return { ...outputs, operator: item.operator };
        if ((item.operator === '===' || item.operator === '!==') && valid('compare')) return { ...outputs, operator: item.operator, compare: item.compare as Literal };
    }
    return null;
}

export function basicSavedLegacyRender(value: unknown, key: string): BasicAutomaticRender | null {
    const entries = object(value), item = Object.hasOwn(entries, key) ? entries[key] : null;
    let remaining = 128;
    const read = (input: unknown, depth: number): BasicAutomaticRender | null => {
        if (--remaining < 0 || depth > 16) return null;
        const node = object(input);
        if (node.kind !== 'branch') return readBasicLegacyValue(input) || readBasicLegacyElement(input, readBasicLegacyValue);
        if (!Object.keys(node).every(field => ['kind', 'test', 'whenTrue', 'whenFalse'].includes(field))) return null;
        const { field, operator, compare } = object(node.test), keys = Object.keys(object(node.test));
        if (typeof field !== 'string' || !keys.includes('field') || !keys.includes('operator')) return null;
        let test: FieldPredicate;
        if ((operator === 'truthy' || operator === 'falsy') && keys.length === 2) test = { field, operator };
        else if ((operator === '===' || operator === '!==') && isLiteral(compare) && keys.includes('compare') && keys.length === 3) test = { field, operator, compare };
        else return null;
        const whenTrue = read(node.whenTrue, depth + 1), whenFalse = read(node.whenFalse, depth + 1);
        return whenTrue && whenFalse ? { kind: 'branch', test, whenTrue, whenFalse } : null;
    };
    return read(item, 0);
}

export function setBasicSavedLegacyRender(option: Record<string, unknown>, key: string, render: BasicAutomaticRender | null): void {
    const entries = { ...object(option.columnMigratedRender) };
    if (render) Object.defineProperty(entries, key, { value: { ...render }, enumerable: true, configurable: true, writable: true });
    else delete entries[key];
    if (Object.keys(entries).length) option.columnMigratedRender = entries; else delete option.columnMigratedRender;
}
