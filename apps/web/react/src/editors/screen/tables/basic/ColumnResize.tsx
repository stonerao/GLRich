import { useRef, type RefObject } from 'react';
import { Button } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';

function length(value: unknown) {
    const result = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    return Number.isFinite(result) ? result : undefined;
}

function constrain(width: number, column: DataRecord) {
    const min = length(column.minWidth), max = length(column.maxWidth);
    return Math.max(0, min ?? 0, Math.min(width, max ?? Infinity));
}

function measure(table: HTMLTableElement | null, index: number, fallback: number) {
    if (!table) return { width: fallback, scale: 1 };
    const bounds = table.getBoundingClientRect(), scale = table.offsetWidth && bounds.width ? bounds.width / table.offsetWidth : 1;
    const column = table.querySelectorAll<HTMLTableColElement>('colgroup > col')[index], width = column?.getBoundingClientRect().width;
    return { width: width ? width / scale : fallback, scale };
}

export function ColumnResize({ label, column, index, table, value, disabled, change }: { label: string; column: DataRecord; index: number; table: RefObject<HTMLTableElement | null>; value?: number; disabled: boolean; change: (width: number) => void }) {
    const drag = useRef<{ pointer: number; start: number; width: number; scale: number } | null>(null);
    const size = () => measure(table.current, index, value ?? length(column.width) ?? 100);
    return <Button type="button" size="sm" variant="ghost" className="screen-table-basic-resize" data-runtime-control disabled={disabled}
        aria-label={'调整 ' + label + ' 列宽'} title="拖动或使用左右方向键调整列宽"
        onPointerDown={event => {
            if (disabled || event.button !== 0) return;
            event.preventDefault(); event.stopPropagation();
            const current = size();
            drag.current = { pointer: event.pointerId, start: event.clientX, ...current };
            event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
            const current = drag.current;
            if (disabled || !current || current.pointer !== event.pointerId) return;
            event.preventDefault(); event.stopPropagation();
            change(constrain(current.width + (event.clientX - current.start) / current.scale, column));
        }}
        onPointerUp={event => { if (drag.current?.pointer === event.pointerId) drag.current = null; }}
        onPointerCancel={event => { if (drag.current?.pointer === event.pointerId) drag.current = null; }}
        onLostPointerCapture={() => { drag.current = null; }}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => {
            if (disabled || event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault(); event.stopPropagation();
            change(constrain(size().width + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 1 : 10), column));
        }} />;
}
