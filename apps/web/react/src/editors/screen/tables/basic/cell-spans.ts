import type { DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { basicEqualRowSpan, hasLegacyColumnSpan } from './column-row-span';

export interface BasicCellSpan { rowSpan: number; colSpan: number }

export function basicCellSpans(rows: DataRecord[], dimensions: DataRecord[], original: (row: DataRecord) => DataRecord, expanded: boolean[] = [], indices: number[] = [], levels: number[] = []): (BasicCellSpan | null)[][] {
    let length = 0;
    const positions = rows.map((_, index) => { const position = length; length += expanded[index] ? 2 : 1; return position; });
    const occupied = Array.from({ length }, () => new Set<number>()), blocked = hasLegacyColumnSpan(dimensions);
    return rows.map((row, rowIndex) => dimensions.map((dimension, columnIndex) => {
        const position = positions[rowIndex];
        if (occupied[position].has(columnIndex)) return null;
        const source = original(row);
        const index = indices[rowIndex] ?? rowIndex;
        const field = (dimension as DataRecord & { [basicEqualRowSpan]?: string })[basicEqualRowSpan];
        let rowSpan = typeof dimension.rowSpan === 'function' ? dimension.rowSpan(source, index) as number : 1;
        if (!blocked && typeof field === 'string') {
            const value = legacyFieldValue(row, field);
            if (typeof value === 'string' && value !== '' || typeof value === 'number' && Number.isFinite(value) || typeof value === 'boolean') {
                while (rowIndex + rowSpan < rows.length && !expanded[rowIndex + rowSpan - 1] && levels[rowIndex + rowSpan] === levels[rowIndex] && Object.is(legacyFieldValue(rows[rowIndex + rowSpan], field), value)) rowSpan++;
            }
        }
        const colSpan = typeof dimension.colSpan === 'function' ? dimension.colSpan(source, index) as number : 1;
        if (rowSpan > 1 || colSpan > 1) {
            for (let y = position; y < Math.min(length, position + rowSpan); y++) {
                for (let x = columnIndex; x < Math.min(dimensions.length, columnIndex + colSpan); x++) {
                    if (y !== position || x !== columnIndex) occupied[y].add(x);
                }
            }
        }
        return { rowSpan, colSpan };
    }));
}
