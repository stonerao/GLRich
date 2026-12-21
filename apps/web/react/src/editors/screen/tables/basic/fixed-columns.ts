import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { DataRecord } from '@w3d/screen-core';

type FixedColumn = { side?: 'left' | 'right'; style?: CSSProperties };

export function useFixedColumns(columns: { key: string }[], dimensions: DataRecord[], headerStructure: unknown, widthRevision: object) {
    const table = useRef<HTMLTableElement>(null), [widths, setWidths] = useState<number[]>([]);
    const signature = JSON.stringify([columns.map((column, index) => [column.key, dimensions[index]?.fixed, dimensions[index]?.width, dimensions[index]?.minWidth, dimensions[index]?.maxWidth]), headerStructure]);
    useLayoutEffect(() => {
        if (!dimensions.some(column => column.fixed === 'left' || column.fixed === 'right')) return;
        const cells = Array.from(table.current?.tHead?.querySelectorAll<HTMLTableCellElement>('th[data-column-key]') || []), byKey = new Map(cells.map(cell => [cell.dataset.columnKey, cell]));
        const body = new Map<string, HTMLTableCellElement>();
        for (const cell of table.current?.querySelectorAll<HTMLTableCellElement>('tbody td[data-col-key]') || [])
            if (cell.colSpan === 1 && cell.dataset.colKey && !body.has(cell.dataset.colKey)) body.set(cell.dataset.colKey, cell);
        const cols = Array.from(table.current?.querySelectorAll<HTMLTableColElement>('colgroup > col') || []);
        const measuredCells = columns.map((column, index) => {
            const header = byKey.get(column.key);
            return header?.colSpan === 1 ? header : body.get(column.key) || cols[index];
        }), measured = new Map<Element, number>();
        const update = () => {
            const next = measuredCells.map(cell => cell ? measured.get(cell) ?? (cell.offsetWidth || cell.getBoundingClientRect().width) : 0);
            setWidths(current => current.length === next.length && current.every((width, index) => width === next[index]) ? current : next);
        };
        const observer = new ResizeObserver(entries => {
            for (const entry of entries) {
                const width = entry.borderBoxSize?.[0]?.inlineSize;
                if (width !== undefined) measured.set(entry.target, width);
                else measured.delete(entry.target);
            }
            update();
        });
        new Set([...measuredCells, table.current]).forEach(cell => { if (cell) observer.observe(cell, { box: 'border-box' }); }); update();
        return () => observer.disconnect();
    }, [signature, widthRevision]);
    const result: FixedColumn[] = columns.map(() => ({}));
    const width = (index: number) => widths[index] || (typeof dimensions[index]?.width === 'number' ? dimensions[index].width as number : 0);
    let left = 0, right = 0;
    dimensions.forEach((column, index) => { if (column.fixed === 'left') { result[index] = { side: 'left', style: { left: `${left}px` } }; left += width(index); } });
    for (let index = dimensions.length - 1; index >= 0; index--) if (dimensions[index].fixed === 'right') {
        result[index] = { side: 'right', style: { right: `${right}px` } }; right += width(index);
    }
    return { table, columns: result };
}
