import type { BasicAutomaticValue } from './legacy-render-migration.ts';
import { inferBasicLegacyAtom, readBasicLegacyAtom, type BasicAtomicNode } from './legacy-atomic-migration.ts';

type StyleValue = string | number | null;
export type BasicElementAttributes = { className?: string; title?: string; style?: string | Record<string, StyleValue> };
export type BasicAutomaticChild = { kind: 'value' | 'string'; value: BasicAutomaticValue } | { kind: 'list'; children: BasicAutomaticChild[] } | BasicAutomaticElement | BasicAtomicNode;
export type BasicAutomaticElement = { kind: 'element'; tag: string; attributes: BasicElementAttributes; child: BasicAutomaticChild | null };
export type BasicAutomaticNode = BasicAutomaticElement | BasicAtomicNode;

const tags = new Set(['span', 'div', 'p', 'strong', 'b', 'em', 'i', 'u', 'small', 'code', 's', 'del', 'mark', 'sup', 'sub', 'br']);
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const keysOnly = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const styleKey = (key: string) => /^(?:--[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9-]*)$/.test(key) && !['constructor', 'prototype'].includes(key);
const styleValue = (value: unknown): value is StyleValue => value === null || typeof value === 'string' || typeof value === 'number' && Number.isFinite(value);

function literal(value: unknown): { value: unknown } | null {
    const node = object(value);
    if (node.type === 'Literal' && (node.value === null || ['string', 'boolean', 'number'].includes(typeof node.value))) return { value: node.value };
    if (node.type === 'TemplateLiteral' && Array.isArray(node.expressions) && node.expressions.length === 0 && Array.isArray(node.quasis)) return { value: object(object(node.quasis[0]).value).cooked };
    const operand = object(node.argument);
    if (node.type === 'UnaryExpression' && (node.operator === '+' || node.operator === '-') && operand.type === 'Literal' && typeof operand.value === 'number') {
        const number = node.operator === '-' ? -operand.value : operand.value;
        if (Number.isFinite(number) && !Object.is(number, -0)) return { value: number };
    }
    return null;
}

function properties(value: unknown): [string, unknown][] | null {
    const node = object(value);
    if (node.type !== 'ObjectExpression' || !Array.isArray(node.properties)) return null;
    const entries: [string, unknown][] = [], seen = new Set<string>();
    for (const item of node.properties) {
        const property = object(item), key = object(property.key);
        if (property.type !== 'Property' || property.kind !== 'init' || property.computed || property.method || property.shorthand) return null;
        const name = key.type === 'Identifier' ? key.name : key.type === 'Literal' ? key.value : null;
        if (typeof name !== 'string' || seen.has(name)) return null;
        seen.add(name); entries.push([name, property.value]);
    }
    return entries;
}

function readStyle(value: unknown): BasicElementAttributes['style'] | undefined {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    if (entries.some(([key, item]) => !styleKey(key) || !styleValue(item))) return undefined;
    return Object.fromEntries(entries) as Record<string, StyleValue>;
}

function inferAttributeEntries(entries: [string, unknown][]): BasicElementAttributes | null {
    const attributes: BasicElementAttributes = {};
    for (const [key, expression] of entries) {
        if (key === 'class' || key === 'title') {
            const item = literal(expression);
            if (!item || typeof item.value !== 'string') return null;
            if (key === 'class') attributes.className = item.value; else attributes.title = item.value;
        } else if (key === 'style') {
            const simple = literal(expression);
            if (simple && typeof simple.value === 'string') { attributes.style = simple.value; continue; }
            const styles = properties(expression);
            if (!styles) return null;
            const result: Record<string, StyleValue> = {};
            for (const [name, entry] of styles) {
                const item = literal(entry);
                if (!styleKey(name) || !item || !styleValue(item.value)) return null;
                result[name] = item.value;
            }
            attributes.style = result;
        } else return null;
    }
    return attributes;
}

function inferAttributes(value: unknown): BasicElementAttributes | null {
    if (literal(value)?.value === null) return {};
    const entries = properties(value);
    return entries ? inferAttributeEntries(entries) : null;
}

function readAttributes(value: unknown): BasicElementAttributes | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const source = object(value), attributes: BasicElementAttributes = {};
    if (!keysOnly(source, ['className', 'title', 'style'])) return null;
    if (Object.hasOwn(source, 'className')) { if (typeof source.className !== 'string') return null; attributes.className = source.className; }
    if (Object.hasOwn(source, 'title')) { if (typeof source.title !== 'string') return null; attributes.title = source.title; }
    if (Object.hasOwn(source, 'style')) { const style = readStyle(source.style); if (style === undefined) return null; attributes.style = style; }
    return attributes;
}

type InferValue = (expression: Record<string, unknown>, parameter: unknown) => BasicAutomaticValue | null;
export function inferBasicLegacyElement(expression: Record<string, unknown>, parameter: unknown, inferValue: InferValue, allowString: boolean, shadowed: string[]): BasicAutomaticNode | null {
    let count = 1;
    const child = (value: unknown, depth: number): BasicAutomaticChild | null => {
        if (++count > 128 || depth > 16) return null;
        const node = object(value);
        if (node.type === 'ArrayExpression' && Array.isArray(node.elements)) {
            const items = node.elements.map(item => child(item, depth + 1));
            return items.every(item => item !== null) ? { kind: 'list', children: items as BasicAutomaticChild[] } : null;
        }
        if (node.type === 'CallExpression' && object(node.callee).type === 'Identifier' && object(node.callee).name === 'h') return element(node, depth);
        if (allowString && node.type === 'CallExpression' && !node.optional && object(node.callee).type === 'Identifier' && object(node.callee).name === 'String' && Array.isArray(node.arguments) && node.arguments.length === 1) {
            const result = inferValue(object(node.arguments[0]), parameter);
            return result ? { kind: 'string', value: result } : null;
        }
        const result = inferValue(node, parameter);
        return result ? { kind: 'value', value: result } : null;
    };
    const element = (node: Record<string, unknown>, depth: number): BasicAutomaticNode | null => {
        if (node.type !== 'CallExpression' || object(node.callee).type !== 'Identifier' || object(node.callee).name !== 'h' || node.optional || !Array.isArray(node.arguments) || node.arguments.length < 1 || node.arguments.length > 3) return null;
        const args = node.arguments, tag = literal(args[0]);
        if (!tag || typeof tag.value !== 'string' || !tags.has(tag.value)) return inferBasicLegacyAtom(node, depth, { properties, literal, attributes: inferAttributeEntries, child, inferValue, parameter, shadowed });
        let attributes: BasicElementAttributes = {}, content: BasicAutomaticChild | null = null;
        if (args.length === 3 || args.length === 2 && object(args[1]).type === 'ObjectExpression') {
            const result = inferAttributes(args[1]);
            if (!result) return null;
            attributes = result;
        }
        if (args.length === 3 || args.length === 2 && object(args[1]).type !== 'ObjectExpression') {
            const expression = args[args.length - 1], twoArgument = args.length === 2;
            // h(tag, row.field) 对对象值会把字段当作属性，不能静态确定含义。
            if (twoArgument && !['Literal', 'TemplateLiteral', 'ArrayExpression', 'CallExpression'].includes(String(object(expression).type))) return null;
            content = child(expression, depth + 1);
            if (!content) return null;
        }
        if (tag.value === 'br' && content) return null;
        return { kind: 'element', tag: tag.value, attributes, child: content };
    };
    return element(expression, 0);
}

export function readBasicLegacyElement(value: unknown, readValue: (value: unknown) => BasicAutomaticValue | null): BasicAutomaticNode | null {
    let count = 0;
    const strictValue = (value: unknown) => {
        const result = readValue(value);
        if (!result) return null;
        const keys = {
            field: ['kind', 'field'], fixed: ['kind', 'field', 'digits'], literal: ['kind', 'value'], fallback: ['kind', 'field', 'operator', 'value'],
            template: ['kind', 'parts'], condition: ['kind', 'field', 'operator', 'compare', 'whenTrue', 'whenFalse']
        };
        if (result.kind === 'condition' && (result.operator === 'truthy' || result.operator === 'falsy') && Object.hasOwn(object(value), 'compare')) return null;
        return keysOnly(object(value), keys[result.kind]) ? result : null;
    };
    const read = (input: unknown, depth: number): BasicAutomaticChild | null => {
        if (++count > 128 || depth > 16) return null;
        const node = object(input);
        if ((node.kind === 'value' || node.kind === 'string') && keysOnly(node, ['kind', 'value']) && Object.hasOwn(node, 'value')) {
            const result = strictValue(node.value);
            return result ? { kind: node.kind, value: result } : null;
        }
        if (node.kind === 'list' && keysOnly(node, ['kind', 'children']) && Array.isArray(node.children)) {
            const items = node.children.map(item => read(item, depth + 1));
            return items.every(item => item !== null) ? { kind: 'list', children: items as BasicAutomaticChild[] } : null;
        }
        if (node.kind === 'atom') return readBasicLegacyAtom(node, depth, { value: strictValue, attributes: readAttributes, child: read });
        if (node.kind !== 'element' || !keysOnly(node, ['kind', 'tag', 'attributes', 'child']) || typeof node.tag !== 'string' || !tags.has(node.tag) || !Object.hasOwn(node, 'child')) return null;
        const attributes = readAttributes(node.attributes);
        if (!attributes) return null;
        const content = node.child === null ? null : read(node.child, depth + 1);
        if (node.child !== null && !content || node.tag === 'br' && content) return null;
        return { kind: 'element', tag: node.tag, attributes, child: content };
    };
    const result = read(value, 0);
    return result?.kind === 'element' || result?.kind === 'atom' ? result : null;
}
