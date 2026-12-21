import JSON5 from 'json5';
import { asRecord, type Config } from '../../core/index.js';

export function methodParameters(value: unknown): Config[] {
    return (Array.isArray(value) ? value : []).map(asRecord);
}

export function findMethodDefinition<T extends { name?: unknown }>(methods: readonly T[], name: unknown): T | undefined {
    const normalized = String(name || '').trim().toLowerCase();
    return methods.find(method => String(method.name || '').trim().toLowerCase() === normalized);
}

export function readMethodValue(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    let text = value.trim();
    while (text.startsWith('(') && text.endsWith(')')) text = text.slice(1, -1).trim();
    try { return JSON5.parse(text); } catch { return value; }
}

export function readMethodObject(parameters: unknown, key: string): { value: Config | null; expression: string } {
    const raw = methodParameters(parameters).find(row => String(row.key || '').trim() === key)?.value;
    if (raw === undefined || raw === '') return { value: {}, expression: '' };
    if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) return { value: raw as Config, expression: JSON.stringify(raw) };
    const expression = String(raw ?? '');
    let text = expression.trim();
    while (text.startsWith('(') && text.endsWith(')')) text = text.slice(1, -1).trim();
    try {
        const value: unknown = JSON5.parse(text);
        if (value !== null && typeof value === 'object' && !Array.isArray(value)) return { value: value as Config, expression };
    } catch { /* 动态表达式保留到事件执行时求值。 */ }
    return { value: null, expression };
}

export function setMethodParameter(parameters: unknown, key: string, value: unknown): Config[] {
    const rows = methodParameters(parameters), text = typeof value === 'string' ? value : JSON.stringify(value);
    const index = rows.findIndex(row => String(row.key || '').trim() === key);
    return index < 0 ? [...rows, { key, value: text }] : rows.map((row, rowIndex) => rowIndex === index ? { ...row, value: text } : row);
}

export function defaultMethodParameters(method: unknown): Config[] {
    const params = asRecord(method).params;
    return (Array.isArray(params) ? params : []).map(asRecord).flatMap(param => {
        const value = Object.hasOwn(param, 'defaultValue') ? param.defaultValue : param.default;
        if (value === undefined || !param.name) return [];
        return [{ key: String(param.name), value: typeof value === 'string' ? value : JSON.stringify(value) }];
    });
}

export function nextMethodParameter(parameters: Config[], definitions: Config[]): Config {
    const used = new Set(parameters.map(row => String(row.key || '').trim()));
    const definition = definitions.find(row => row.name && !used.has(String(row.name).trim()));
    if (!definition) return { key: '', value: '' };
    const value = Object.hasOwn(definition, 'defaultValue') ? definition.defaultValue : definition.default;
    return { key: String(definition.name).trim(), value: value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value) };
}

export function methodParameterHints(parameter: Config, definitions: Config[]) {
    const definition = definitions.find(row => String(row.name || '').trim() === String(parameter.key || '').trim());
    return {
        name: String(definition?.title || definition?.name || 'key'),
        value: definition ? String(definition.description || `${definition.title || definition.name}（${definition.type || 'string'}）`) : 'JS 表达式'
    };
}

export const currentMethodTarget = '({ meshNames: [current.name] })';
