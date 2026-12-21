import { record, type DataRecord } from '@w3d/screen-core';

export function basicColumnKey(column: unknown, index: number) {
    if (typeof column === 'string') return column;
    const value = record(column);
    if (value.type === 'selection' || value.type === 'expand') return `__n_${value.type}__`;
    return String(value.key ?? value.name ?? index);
}

export function basicLeafColumns(columns: unknown[]): unknown[] {
    return columns.flatMap(column => {
        const children = record(column).children;
        return Array.isArray(children) && children.length ? basicLeafColumns(children) : [column];
    });
}

type Group = { id: string; column: DataRecord; align: unknown; topLevel: boolean };
export type BasicHeaderCell = { kind: 'group'; id: string; column: DataRecord; align: unknown; topLevel: boolean; start: number; end: number; colSpan: number } | { kind: 'leaf'; id: string; index: number; colSpan: number; rowSpan: number; topLevel: boolean; hidden: boolean };

export function basicHeaderRows(dimensions: unknown[], columns: { key: string }[], metadata: DataRecord[]): BasicHeaderCell[][] {
    const byKey = new Map<string, Group[]>(), byObject = new WeakMap<object, Group[]>();
    let leafIndex = 0;
    const visit = (items: unknown[], parents: Group[], prefix: string) => items.forEach((item, index) => {
        const value = record(item), children = value.children, id = `${prefix}.${index}`;
        if (Array.isArray(children) && children.length) visit(children, [...parents, { id, column: value, align: value.titleAlign, topLevel: !parents.length }], id);
        else {
            byKey.set(basicColumnKey(item, leafIndex++), parents);
            if (item && typeof item === 'object' && !Array.isArray(item)) byObject.set(item, parents);
        }
    });
    visit(dimensions, [], '');
    const paths = columns.map((column, index) => byObject.get(metadata[index]) ?? byKey.get(column.key) ?? []);
    const depth = Math.max(1, ...paths.map(path => path.length + 1));
    const rows = Array.from({ length: depth }, (_, level) => {
        const cells: BasicHeaderCell[] = [], hideUntil = new Map<string, number>();
        for (let index = 0; index < columns.length;) {
            const path = paths[index];
            if (level > path.length) { index++; continue; }
            if (level === path.length) {
                const parent = path.at(-1)?.id || '', hidden = index < (hideUntil.get(parent) || 0);
                const colSpan = typeof metadata[index].titleColSpan === 'number' ? metadata[index].titleColSpan as number : 1;
                if (!hidden && colSpan > 1) hideUntil.set(parent, index + colSpan);
                cells.push({ kind: 'leaf', id: 'leaf:' + index, index, colSpan, rowSpan: depth - level, topLevel: !path.length, hidden }); index++; continue;
            }
            const group = path[level]; let end = index + 1;
            while (end < columns.length && paths[end][level]?.id === group.id) end++;
            cells.push({ kind: 'group', ...group, id: group.id + ':' + index, start: index, end, colSpan: end - index }); index = end;
        }
        return cells;
    });
    for (let level = depth - 2; level >= 0; level--) for (const cell of rows[level]) {
        if (cell.kind !== 'group') continue;
        cell.colSpan = rows[level + 1].reduce((total, child) => {
            const index = child.kind === 'group' ? child.start : child.index;
            return index >= cell.start && index < cell.end && !(child.kind === 'leaf' && child.hidden) ? total + child.colSpan : total;
        }, 0);
    }
    return rows;
}
