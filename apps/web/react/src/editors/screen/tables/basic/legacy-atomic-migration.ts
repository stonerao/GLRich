import type { BasicAutomaticChild, BasicElementAttributes } from './legacy-element-migration.ts';
import type { BasicAutomaticValue } from './legacy-render-migration.ts';

export type BasicAtomicType = 'default' | 'primary' | 'info' | 'success' | 'warning' | 'error';
export type BasicAtomicNode = {
    kind: 'atom'; atom: 'badge' | 'text'; type: BasicAutomaticValue; attributes: BasicElementAttributes; child: BasicAutomaticChild | null; childMode: 'value' | 'slot';
    size?: 'small' | 'medium' | 'large'; round?: boolean; bordered?: boolean;
    depth?: 1 | 2 | 3; strong?: boolean; italic?: boolean; underline?: boolean; deleted?: boolean; code?: boolean;
};

type Node = Record<string, unknown>;
type Entries = [string, unknown][];
const object = (value: unknown): Node => value && typeof value === 'object' && !Array.isArray(value) ? value as Node : {};
const types = new Set<BasicAtomicType>(['default', 'primary', 'info', 'success', 'warning', 'error']);
const isType = (value: unknown): value is BasicAtomicType => typeof value === 'string' && types.has(value as BasicAtomicType);
const semanticValue = (value: BasicAutomaticValue | null): value is BasicAutomaticValue => Boolean(value && (value.kind === 'literal' && isType(value.value) || value.kind === 'condition' && isType(value.whenTrue) && isType(value.whenFalse)));
const only = (value: Node, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));

interface InferHelpers {
    properties(value: unknown): Entries | null;
    literal(value: unknown): { value: unknown } | null;
    attributes(entries: Entries): BasicElementAttributes | null;
    child(value: unknown, depth: number): BasicAutomaticChild | null;
    inferValue(expression: Node, parameter: unknown): BasicAutomaticValue | null;
    parameter: unknown;
    shadowed: string[];
}

function slotExpression(value: unknown): unknown | null {
    const fn = object(value);
    if (!['ArrowFunctionExpression', 'FunctionExpression'].includes(String(fn.type)) || fn.async || fn.generator || fn.id || !Array.isArray(fn.params) || fn.params.length) return null;
    const body = object(fn.body);
    if (body.type !== 'BlockStatement') return body;
    if (!Array.isArray(body.body) || body.body.length !== 1 || object(body.body[0]).type !== 'ReturnStatement') return null;
    return object(body.body[0]).argument || null;
}

export function inferBasicLegacyAtom(node: Node, depth: number, helpers: InferHelpers): BasicAtomicNode | null {
    const args = node.arguments;
    if (!Array.isArray(args) || args.length < 1 || args.length > 3) return null;
    const name = object(args[0]);
    if (name.type !== 'Identifier' || !['NTag', 'NText'].includes(String(name.name)) || helpers.shadowed.includes(String(name.name))) return null;
    const atom = name.name === 'NTag' ? 'badge' : 'text';
    let entries: Entries = [], content: BasicAutomaticChild | null = null, childMode: BasicAtomicNode['childMode'] = 'value';
    if (args.length === 3 || args.length === 2 && object(args[1]).type === 'ObjectExpression') {
        const props = helpers.literal(args[1])?.value === null ? [] : helpers.properties(args[1]);
        if (!props) return null;
        entries = props;
    }
    if (args.length === 3 || args.length === 2 && object(args[1]).type !== 'ObjectExpression') {
        let expression = args[args.length - 1];
        if (object(expression).type === 'ObjectExpression') {
            const slots = helpers.properties(expression);
            if (!slots || slots.length !== 1 || slots[0][0] !== 'default') return null;
            expression = slotExpression(slots[0][1]); childMode = 'slot';
        } else if (['ArrowFunctionExpression', 'FunctionExpression'].includes(String(object(expression).type))) { expression = slotExpression(expression); childMode = 'slot'; }
        else if (args.length === 2 && !['Literal', 'TemplateLiteral', 'ArrayExpression', 'CallExpression'].includes(String(object(expression).type))) return null;
        if (!expression) return null;
        content = helpers.child(expression, depth + 1);
        if (!content) return null;
    }
    const attrs = helpers.attributes(entries.filter(([key]) => ['class', 'title', 'style'].includes(key)));
    if (!attrs) return null;
    const result: BasicAtomicNode = { kind: 'atom', atom, type: { kind: 'literal', value: 'default' }, attributes: attrs, child: content, childMode };
    for (const [key, expression] of entries) {
        if (['class', 'title', 'style'].includes(key)) continue;
        if (key === 'type') {
            const value = helpers.inferValue(object(expression), helpers.parameter);
            if (!semanticValue(value)) return null;
            result.type = value; continue;
        }
        const value = helpers.literal(expression);
        if (!value) return null;
        if (atom === 'badge') {
            if (key === 'size' && ['small', 'medium', 'large'].includes(String(value.value))) result.size = value.value as BasicAtomicNode['size'];
            else if ((key === 'round' || key === 'bordered') && typeof value.value === 'boolean') result[key] = value.value;
            else if (['closable', 'checkable', 'disabled', 'strong'].includes(key) && value.value === false) continue;
            else return null;
        } else {
            if (key === 'depth' && [1, 2, 3, '1', '2', '3'].includes(value.value as number | string)) result.depth = Number(value.value) as 1 | 2 | 3;
            else if (['strong', 'italic', 'underline', 'delete', 'code'].includes(key) && typeof value.value === 'boolean') result[key === 'delete' ? 'deleted' : key as 'strong' | 'italic' | 'underline' | 'code'] = value.value;
            else return null;
        }
    }
    return result;
}

interface ReadHelpers {
    value(value: unknown): BasicAutomaticValue | null;
    attributes(value: unknown): BasicElementAttributes | null;
    child(value: unknown, depth: number): BasicAutomaticChild | null;
}

export function readBasicLegacyAtom(input: unknown, depth: number, helpers: ReadHelpers): BasicAtomicNode | null {
    const node = object(input), shared = ['kind', 'atom', 'type', 'attributes', 'child', 'childMode'];
    if (node.kind !== 'atom' || node.atom !== 'badge' && node.atom !== 'text' || node.childMode !== 'value' && node.childMode !== 'slot' || !Object.hasOwn(node, 'child')) return null;
    const allowed = node.atom === 'badge' ? [...shared, 'size', 'round', 'bordered'] : [...shared, 'depth', 'strong', 'italic', 'underline', 'deleted', 'code'];
    if (!only(node, allowed)) return null;
    const value = helpers.value(node.type), attributes = helpers.attributes(node.attributes);
    if (!semanticValue(value) || !attributes) return null;
    const child = node.child === null ? null : helpers.child(node.child, depth + 1);
    if (node.child !== null && !child) return null;
    const result: BasicAtomicNode = { kind: 'atom', atom: node.atom as 'badge' | 'text', type: value, attributes, child, childMode: node.childMode as BasicAtomicNode['childMode'] };
    if (node.atom === 'badge') {
        if (Object.hasOwn(node, 'size')) { if (typeof node.size !== 'string' || !['small', 'medium', 'large'].includes(node.size)) return null; result.size = node.size as BasicAtomicNode['size']; }
        for (const key of ['round', 'bordered'] as const) if (Object.hasOwn(node, key)) { if (typeof node[key] !== 'boolean') return null; result[key] = node[key]; }
    } else {
        if (Object.hasOwn(node, 'depth')) { if (![1, 2, 3].includes(node.depth as number)) return null; result.depth = node.depth as 1 | 2 | 3; }
        for (const key of ['strong', 'italic', 'underline', 'deleted', 'code'] as const) if (Object.hasOwn(node, key)) { if (typeof node[key] !== 'boolean') return null; result[key] = node[key]; }
    }
    return result;
}
