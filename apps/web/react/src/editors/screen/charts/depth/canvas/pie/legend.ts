import { record, type DataRecord } from '@w3d/screen-core';
import { fitPieText, type PieRect } from './layout';

export interface PieLegendEntry { index: number; name: string; value: number; percent: string; selected: boolean; color: unknown }
export interface PieLegendItem extends PieRect { entry: PieLegendEntry; pieces: string[]; widths: number[] }
export interface PieLegendPlan {
    rect: PieRect;
    items: PieLegendItem[];
    page: number;
    pageCount: number;
    fontSize: number;
    iconWidth: number;
    iconHeight: number;
    previous?: PieRect;
    next?: PieRect;
}

function position(value: unknown, size: number, extent: number, fallback: string) {
    const current = value ?? fallback;
    const keywords: Record<string, number> = { left: 20, top: 20, right: size - extent - 20, bottom: size - extent - 20, center: (size - extent) / 2 };
    const raw = String(current).endsWith('%') ? size * parseFloat(String(current)) / 100 : keywords[String(current)] ?? Number(current);
    return Math.max(8, Math.min(size - extent - 8, Number.isFinite(raw) ? raw : 20));
}

function characters(text: string, limit: number) {
    const value = Array.from(text);
    return value.length > limit ? value.slice(0, limit).join('') + '...' : text;
}

export function planPieLegend(size: { width: number; height: number }, entries: PieLegendEntry[], pie: DataRecord, legend: DataRecord, page: number, ctx: Pick<CanvasRenderingContext2D, 'font' | 'measureText'>, title?: PieRect): PieLegendPlan {
    const header = title ? Math.min(size.height - 40, title.y + title.height + 8) : 0;
    const availableWidth = Math.max(1, size.width - 40), availableHeight = Math.max(1, size.height - 40 - header);
    const vertical = (pie.legendLayout ?? 'vertical') === 'vertical', horizontal = pie.legendLayout === 'horizontal';
    const fontSize = Math.max(1, Math.min(Number(record(legend.textStyle).fontSize) || 12, availableHeight / 3));
    ctx.font = `${record(legend.textStyle).fontWeight || 'normal'} ${fontSize}px Arial`;
    const measure = (text: string) => ctx.measureText(text).width;
    const iconWidth = Math.min(Number(legend.itemWidth) || 12, availableWidth / 4), iconHeight = Math.min(Number(legend.itemHeight) || 12, fontSize);
    const maxWidth = vertical ? availableWidth * 0.48 : availableWidth, rowGap = Math.max(0, Number(pie.legendRowGap ?? 10)), colGap = Math.max(0, Number(pie.legendColGap ?? 10));
    const itemsPerRow = vertical ? 1 : horizontal ? Infinity : Math.max(1, Math.floor(Number(pie.legendItemsPerRow) || 4));
    const rowHeight = Math.max(fontSize, iconHeight), rows: PieLegendItem[][] = [];
    let row: PieLegendItem[] = [], rowWidth = 0;
    for (const entry of entries) {
        const pieces = [characters(entry.name, Math.max(1, Number(pie.legendMaxChars) || 10))];
        if (pie.legendShowValue) pieces.push(String(entry.value));
        if (pie.legendShowPercent !== false) pieces.push(entry.selected ? characters(entry.percent + '%', Math.max(1, Number(pie.legendPercentChars) || 10)) : '—');
        const textWidth = Math.max(0, maxWidth - iconWidth - 6 - (pieces.length - 1) * 8), desired = pieces.map(measure);
        if (pie.legendShowPercent !== false) desired[desired.length - 1] = Math.max(desired.at(-1)!, measure(characters('100.00%', Math.max(1, Number(pie.legendPercentChars) || 10))));
        const total = desired.reduce((sum, width) => sum + width, 0);
        const nameBudget = total <= textWidth ? desired[0] : Math.min(desired[0], pieces.length > 1 ? textWidth * 0.55 : textWidth);
        const numericWidth = Math.max(1, total - desired[0]);
        const widths = [nameBudget, ...desired.slice(1).map(width => Math.min(width, (textWidth - nameBudget) * width / numericWidth))];
        const fitted = pieces.map((text, index) => fitPieText(text, widths[index], measure));
        const width = iconWidth + 6 + widths.reduce((sum, value) => sum + value, 0) + (pieces.length - 1) * 8;
        if (row.length && (row.length >= itemsPerRow || rowWidth + width > availableWidth)) { rows.push(row); row = []; rowWidth = 0; }
        row.push({ entry, pieces: fitted, widths, x: rowWidth, y: 0, width, height: rowHeight }); rowWidth += width + colGap;
    }
    if (row.length) rows.push(row);
    const heightBudget = vertical ? availableHeight : Math.max(rowHeight, availableHeight * 0.4);
    let rowsPerPage = horizontal ? 1 : Math.max(1, Math.floor((heightBudget + rowGap) / (rowHeight + rowGap)));
    if (rows.length > rowsPerPage) rowsPerPage = horizontal ? 1 : Math.max(1, Math.floor((heightBudget - 24 + rowGap) / (rowHeight + rowGap)));
    const pageCount = Math.max(1, Math.ceil(rows.length / rowsPerPage)), currentPage = Math.max(0, Math.min(pageCount - 1, page));
    const width = Math.min(availableWidth, Math.max(pageCount > 1 ? Math.min(96, availableWidth) : 0, ...rows.map(row => row.at(-1)!.x + row.at(-1)!.width)));
    const contentHeight = Math.max(0, Math.min(rowsPerPage, rows.length) * (rowHeight + rowGap) - rowGap), height = contentHeight + (pageCount > 1 ? 24 : 0);
    const rect: PieRect = { x: position(legend.left, size.width, width, 'right'), y: position(legend.top, size.height, height, 'center'), width, height };
    if (title) rect.y = Math.max(header + 8, rect.y);
    rect.dock = vertical ? rect.x + width / 2 < size.width / 2 ? 'left' : 'right' : rect.y + height / 2 < size.height / 2 ? 'top' : 'bottom';
    const items = rows.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage).flatMap((row, index) => row.map(item => ({ ...item, x: rect.x + item.x, y: rect.y + index * (rowHeight + rowGap) })));
    const pagerY = rect.y + contentHeight + 2, buttonWidth = Math.min(20, width / 4);
    return { rect, items, page: currentPage, pageCount, fontSize, iconWidth, iconHeight,
        previous: pageCount > 1 ? { x: rect.x, y: pagerY, width: buttonWidth, height: 20 } : undefined,
        next: pageCount > 1 ? { x: rect.x + width - buttonWidth, y: pagerY, width: buttonWidth, height: 20 } : undefined };
}
