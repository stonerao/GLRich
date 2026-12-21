import type { DataRecord } from '@w3d/screen-core';

export const pageSize = 25;
export const namesOf = (rows: DataRecord[]) => [...new Set(rows.flatMap(row => Object.keys(row)))];
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function hasUniqueKeys(rows: DataRecord[], field: string) {
    const values = rows.map(row => row[field]);
    return Boolean(field) && values.every(value => typeof value === 'string' && value.trim() ||
        typeof value === 'number' && Number.isFinite(value)) && new Set(values).size === values.length;
}

export function inferPrimaryKey(rows: DataRecord[]) {
    if (!rows.length) return '';
    if (hasUniqueKeys(rows, 'id')) return 'id';
    const candidates = namesOf(rows).filter(field => /(?:^|[._])id$|Id$/.test(field) && hasUniqueKeys(rows, field));
    return candidates.length === 1 ? candidates[0] : '';
}

export function typedCell(text: string, example: unknown) {
    if (typeof example === 'string') return text;
    if (text === '') return null;
    if (typeof example === 'number') {
        const value = Number(text);
        if (!text.trim() || !Number.isFinite(value)) throw Error('请输入有效数值');
        return value;
    }
    if (typeof example === 'boolean') {
        if (!['true', 'false'].includes(text)) throw Error('请输入 true 或 false');
        return text === 'true';
    }
    if (example && typeof example === 'object') return JSON.parse(text) as unknown;
    return text;
}

export function applyTablePaste(text: string, rows: DataRecord[], fields: string[], primaryKey: string) {
    const [header, ...lines] = text.replace(/^\uFEFF/, '').replace(/(\r?\n)+$/, '').split(/\r?\n/);
    const columns = header.split('\t').map(value => value.trim());
    if (!columns.includes(primaryKey) || new Set(columns).size !== columns.length || columns.some(name => !fields.includes(name))) {
        throw Error('首行需要包含主键和已有列名，列名不能重复');
    }
    if (!lines.length) throw Error('请粘贴至少一行记录');
    const examples = new Map(fields.map(field => [field, rows.find(row => row[field] != null)?.[field]]));
    const index = new Map(rows.map(row => [row[primaryKey], row]));
    const seen = new Set<unknown>();
    for (const [i, line] of lines.entries()) {
        const values = line.split('\t');
        if (values.length !== columns.length) throw Error('粘贴的第 ' + (i + 2) + ' 行列数与表头不一致');
        const next = Object.fromEntries(columns.map((column, at) => [column, typedCell(values[at], examples.get(column))]));
        const key = next[primaryKey];
        if (key == null || key === '' || seen.has(key)) throw Error('粘贴的第 ' + (i + 2) + ' 行主键为空或重复');
        seen.add(key);
        index.set(key, { ...index.get(key), ...next });
    }
    return [...index.values()];
}
