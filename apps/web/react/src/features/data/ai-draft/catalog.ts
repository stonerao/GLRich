import type { DataDraftRequest } from '@w3d/contracts/schemas';

export type DraftTable = NonNullable<NonNullable<DataDraftRequest['context']>['tables']>[number];

export async function draftTables(tables: string[], preferred: string[], input: string, read: (table: string) => Promise<DraftTable['fields']>) {
    const lower = input.toLowerCase();
    const selected = tables.filter(name => lower.includes(name.toLowerCase()) || lower.includes(name.split('.').at(-1)!.toLowerCase()));
    const names = [...new Set([...selected, ...preferred.filter(name => tables.includes(name)), ...tables])].slice(0, 12);
    return Promise.all(names.map(async name => ({ name, fields: (await read(name)).slice(0, 100) })));
}

export function requireDraftTable(catalog: DraftTable[] | undefined, name: string) {
    const table = catalog?.find(item => item.name === name);
    if (!table) throw Error('当前来源中未找到表「' + name + '」。');
    return table;
}

export function requireDraftField(table: DraftTable, name: string) {
    const field = table.fields.find(item => item.name === name);
    if (!field) throw Error('表「' + table.name + '」中未找到字段「' + name + '」。');
    return field;
}
