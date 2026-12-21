import { buildFontString, parseLength } from './utils';
import { createLegendFill, bindLegendIcon } from './bindHelpers';
export interface BindLegendOptions {
    ctx: CanvasRenderingContext2D;
    rect: {
        width: number;
        height: number;
    };
    legendConfig: any;
    valueFields: string[];
    colors: any[];
    data: any[];
    categoryField: string;
    useMultipleColors: boolean;
    textColor: string;
    visibleSet?: Set<string>;
    pageIndex?: number;
    headerBottom?: number;
}
export type LegendVisibilityMode = 'series' | 'category' | 'single';
export type LegendHitBox = {
    x: number;
    y: number;
    w: number;
    h: number;
    kind: 'item' | 'pagerPrev' | 'pagerNext';
    name?: string;
};
export interface BindLegendResult {
    hitBoxes: LegendHitBox[];
    pageCount: number;
    pageIndex: number;
    labels: string[];
    mode: LegendVisibilityMode;
}
export const bindLegend = (options: BindLegendOptions): BindLegendResult => {
    const { ctx, rect, legendConfig, valueFields, colors, data, categoryField, useMultipleColors, textColor, visibleSet, pageIndex } = options;
    if (legendConfig.show === false) {
        return { hitBoxes: [], pageCount: 0, pageIndex: 0, labels: [], mode: 'series' };
    }
    const legendItems: Array<{
        label: string;
        color: any;
    }> = [];
    const mode: LegendVisibilityMode = valueFields.length > 1 ? 'series' : useMultipleColors ? 'category' : 'single';
    if (valueFields.length > 1) {
        valueFields.forEach((field: string, dimIndex: number) => {
            const colorIndex = useMultipleColors ? dimIndex % colors.length : 0;
            legendItems.push({ label: field, color: colors[colorIndex] });
        });
    }
    else {
        if (useMultipleColors) {
            data.forEach((item: any, categoryIndex: number) => {
                const categoryName = (item?.[categoryField] ?? `Item ${categoryIndex + 1}`).toString();
                const colorIndex = categoryIndex % colors.length;
                legendItems.push({ label: categoryName, color: colors[colorIndex] });
            });
        }
        else {
            legendItems.push({ label: valueFields[0] || '数值', color: colors[0] });
        }
    }
    if (legendItems.length === 0) {
        return { hitBoxes: [], pageCount: 0, pageIndex: 0, labels: [], mode };
    }
    const legendIcon = legendConfig.icon || 'rect';
    const legendIconWidth = legendConfig.itemWidth || 14;
    const legendIconHeight = legendConfig.itemHeight || 14;
    const legendItemGap = legendConfig.itemGap || 20;
    const legendFontSize = legendConfig.fontSize || legendConfig.textStyle?.fontSize || 12;
    const legendFontFamily = legendConfig.fontFamily || legendConfig.textStyle?.fontFamily || 'Arial';
    const legendTextColor = legendConfig.textStyle?.color || textColor;
    const legendLabelSpacing = 8;
    const legendType = legendConfig.type === 'scroll' ? 'scroll' : 'plain';
    ctx.save();
    ctx.font = buildFontString({ fontSize: legendFontSize, fontFamily: legendFontFamily }, legendFontSize, legendFontFamily);
    const itemWidths: number[] = [];
    const labelWidths: number[] = [];
    legendItems.forEach((legendItem) => {
        const labelWidth = ctx.measureText(legendItem.label).width;
        labelWidths.push(labelWidth);
        itemWidths.push(legendIconWidth + legendLabelSpacing + labelWidth);
    });
    const orient = (legendConfig.orient || 'horizontal') as 'horizontal' | 'vertical';
    const rowGap = 10;
    let legendStartX: number;
    let legendStartY: number;
    const leftConfig = legendConfig.left;
    const rightConfig = legendConfig.right;
    const topConfig = options.headerBottom !== undefined && (legendConfig.top === 'top' || legendConfig.top === undefined || legendConfig.top === 0) ? options.headerBottom + 8 : legendConfig.top;
    const bottomConfig = legendConfig.bottom;
    const availableWidth = rect.width - 20;
    const availableHeight = rect.height - 20;
    const hitBoxes: LegendHitBox[] = [];
    const labels = legendItems.map(i => i.label);
    let normalizedPageIndex = Number.isFinite(pageIndex as any) ? (pageIndex as number) : 0;
    const isVisible = (label: string) => {
        if (!visibleSet)
            return true;
        return visibleSet.has(label);
    };
    if (legendType === 'scroll') {
        const arrowSize = 10;
        const ctrlGap = 6;
        const pageTextW = ctx.measureText('88/88').width;
        const controlsWidth = orient === 'horizontal' ? (arrowSize * 2 + ctrlGap * 2 + pageTextW) : (arrowSize + 4);
        const controlsHeight = orient === 'vertical' ? (arrowSize * 2 + ctrlGap * 2 + legendFontSize) : (arrowSize + 4);
        const pages: number[][] = [];
        if (orient === 'horizontal') {
            const itemAreaWidth = Math.max(0, availableWidth - controlsWidth);
            let page: number[] = [];
            let w = 0;
            itemWidths.forEach((iw, idx) => {
                const add = (page.length > 0 ? legendItemGap : 0) + iw;
                if (page.length > 0 && w + add > itemAreaWidth) {
                    pages.push(page);
                    page = [idx];
                    w = iw;
                }
                else {
                    page.push(idx);
                    w += add;
                }
            });
            if (page.length > 0)
                pages.push(page);
        }
        else {
            const itemAreaHeight = Math.max(0, availableHeight - controlsHeight);
            const perPage = Math.max(1, Math.floor((itemAreaHeight + legendItemGap) / (legendIconHeight + legendItemGap)));
            for (let i = 0; i < legendItems.length; i += perPage) {
                pages.push(Array.from({ length: Math.min(perPage, legendItems.length - i) }, (_, k) => i + k));
            }
        }
        const pageCount = pages.length;
        normalizedPageIndex = Math.max(0, Math.min(normalizedPageIndex, Math.max(0, pageCount - 1)));
        const page = pages[normalizedPageIndex] || [];
        let pageItemsWidth = 0;
        let pageItemsHeight = 0;
        if (orient === 'horizontal') {
            page.forEach((idx, i) => { pageItemsWidth += itemWidths[idx] + (i > 0 ? legendItemGap : 0); });
            pageItemsHeight = Math.max(legendIconHeight, Math.round(legendFontSize * 1.25));
        }
        else {
            pageItemsWidth = page.reduce((max, idx) => Math.max(max, itemWidths[idx]), 0);
            pageItemsHeight = page.length * (legendIconHeight + legendItemGap) - (page.length > 0 ? legendItemGap : 0);
        }
        const totalLegendWidth = orient === 'horizontal' ? (pageItemsWidth + (pageCount > 1 ? (ctrlGap + controlsWidth) : 0)) : Math.max(pageItemsWidth, arrowSize + 4);
        if (leftConfig === 'center' || (!leftConfig && !rightConfig))
            legendStartX = (rect.width - totalLegendWidth) / 2;
        else if (leftConfig === 'right' || (leftConfig === undefined && rightConfig !== undefined))
            legendStartX = rect.width - totalLegendWidth - 10;
        else
            legendStartX = 10;
        const totalLegendHeight = orient === 'horizontal' ? pageItemsHeight : (pageItemsHeight + ctrlGap + controlsHeight);
        if (topConfig === 'top' || topConfig === undefined)
            legendStartY = 10;
        else if (topConfig === 'middle')
            legendStartY = (rect.height - totalLegendHeight) / 2;
        else if (topConfig === 'bottom')
            legendStartY = rect.height - totalLegendHeight - 10;
        else
            legendStartY = parseLength(topConfig, rect.height, 10);
        if (orient === 'horizontal') {
            const centerY = legendStartY + pageItemsHeight / 2;
            let x = legendStartX;
            page.forEach((idx) => {
                const legendItem = legendItems[idx];
                const fillStyle = createLegendFill(ctx, legendItem.color, x, centerY, legendIconWidth, legendIconHeight);
                const visible = isVisible(legendItem.label);
                ctx.save();
                ctx.globalAlpha = visible ? 1 : 0.4;
                bindLegendIcon(ctx, legendIcon, x, centerY, legendIconWidth, legendIconHeight, fillStyle);
                ctx.fillStyle = legendTextColor;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(legendItem.label, x + legendIconWidth + legendLabelSpacing, centerY);
                ctx.restore();
                hitBoxes.push({ x: x - 4, y: centerY - pageItemsHeight / 2 - 4, w: itemWidths[idx] + 8, h: pageItemsHeight + 8, kind: 'item', name: legendItem.label });
                x += itemWidths[idx] + legendItemGap;
            });
            if (pageCount > 1) {
                const pagerX = legendStartX + pageItemsWidth + ctrlGap;
                const pagerY = centerY;
                const pageText = `${normalizedPageIndex + 1}/${pageCount}`;
                const pageTextWidth = ctx.measureText(pageText).width;
                const width = arrowSize * 2 + ctrlGap * 2 + pageTextWidth;
                ctx.save();
                ctx.globalAlpha = normalizedPageIndex > 0 ? 1 : 0.35;
                ctx.beginPath();
                ctx.moveTo(pagerX + 6, pagerY - arrowSize / 2);
                ctx.lineTo(pagerX + 6, pagerY + arrowSize / 2);
                ctx.lineTo(pagerX + 2, pagerY);
                ctx.closePath();
                ctx.fillStyle = legendTextColor;
                ctx.fill();
                ctx.restore();
                ctx.fillStyle = legendTextColor;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(pageText, pagerX + arrowSize + ctrlGap, pagerY);
                const nextX = pagerX + width - 6;
                ctx.save();
                ctx.globalAlpha = normalizedPageIndex < pageCount - 1 ? 1 : 0.35;
                ctx.beginPath();
                ctx.moveTo(nextX - 4, pagerY - arrowSize / 2);
                ctx.lineTo(nextX - 4, pagerY + arrowSize / 2);
                ctx.lineTo(nextX, pagerY);
                ctx.closePath();
                ctx.fillStyle = legendTextColor;
                ctx.fill();
                ctx.restore();
                hitBoxes.push({ x: pagerX, y: pagerY - arrowSize / 2 - 4, w: arrowSize + 8, h: arrowSize + 8, kind: 'pagerPrev' });
                hitBoxes.push({ x: pagerX + width - (arrowSize + 8), y: pagerY - arrowSize / 2 - 4, w: arrowSize + 8, h: arrowSize + 8, kind: 'pagerNext' });
            }
        }
        else {
            let y = legendStartY;
            page.forEach((idx) => {
                const legendItem = legendItems[idx];
                const centerY = y + legendIconHeight / 2;
                const fillStyle = createLegendFill(ctx, legendItem.color, legendStartX, centerY, legendIconWidth, legendIconHeight);
                const visible = isVisible(legendItem.label);
                ctx.save();
                ctx.globalAlpha = visible ? 1 : 0.4;
                bindLegendIcon(ctx, legendIcon, legendStartX, centerY, legendIconWidth, legendIconHeight, fillStyle);
                ctx.fillStyle = legendTextColor;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(legendItem.label, legendStartX + legendIconWidth + legendLabelSpacing, centerY);
                ctx.restore();
                hitBoxes.push({ x: legendStartX - 4, y: y - 4, w: itemWidths[idx] + 8, h: legendIconHeight + 8, kind: 'item', name: legendItem.label });
                y += legendIconHeight + legendItemGap;
            });
            if (pageCount > 1) {
                const pagerX = legendStartX + page.reduce((max, idx) => Math.max(max, itemWidths[idx]), 0) / 2;
                const pagerY = legendStartY + pageItemsHeight + ctrlGap;
                const pageText = `${normalizedPageIndex + 1}/${pageCount}`;
                ctx.save();
                ctx.globalAlpha = normalizedPageIndex > 0 ? 1 : 0.35;
                ctx.beginPath();
                ctx.moveTo(pagerX - arrowSize / 2, pagerY + 6);
                ctx.lineTo(pagerX + arrowSize / 2, pagerY + 6);
                ctx.lineTo(pagerX, pagerY + 2);
                ctx.closePath();
                ctx.fillStyle = legendTextColor;
                ctx.fill();
                ctx.restore();
                ctx.fillStyle = legendTextColor;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillText(pageText, pagerX, pagerY + arrowSize + ctrlGap);
                const downY = pagerY + arrowSize + ctrlGap + legendFontSize + ctrlGap;
                ctx.save();
                ctx.globalAlpha = normalizedPageIndex < pageCount - 1 ? 1 : 0.35;
                ctx.beginPath();
                ctx.moveTo(pagerX - arrowSize / 2, downY - 2);
                ctx.lineTo(pagerX + arrowSize / 2, downY - 2);
                ctx.lineTo(pagerX, downY + 2);
                ctx.closePath();
                ctx.fillStyle = legendTextColor;
                ctx.fill();
                ctx.restore();
                hitBoxes.push({ x: pagerX - arrowSize / 2 - 6, y: pagerY, w: arrowSize + 12, h: arrowSize + 12, kind: 'pagerPrev' });
                hitBoxes.push({ x: pagerX - arrowSize / 2 - 6, y: downY - 10, w: arrowSize + 12, h: arrowSize + 12, kind: 'pagerNext' });
            }
        }
        ctx.restore();
        return { hitBoxes, pageCount, pageIndex: normalizedPageIndex, labels, mode };
    }
    if (orient === 'horizontal') {
        let currentRowWidth = 0;
        let rowCount = 1;
        const rows: number[][] = [];
        let currentRow: number[] = [];
        itemWidths.forEach((itemWidth, idx) => {
            const itemTotalWidth = itemWidth + (currentRow.length > 0 ? legendItemGap : 0);
            if (currentRowWidth + itemTotalWidth > availableWidth && currentRow.length > 0) {
                rows.push(currentRow);
                currentRow = [idx];
                currentRowWidth = itemWidth;
                rowCount++;
            }
            else {
                currentRow.push(idx);
                currentRowWidth += itemTotalWidth;
            }
        });
        if (currentRow.length > 0) {
            rows.push(currentRow);
        }
        const rowData = rows.map((row) => {
            let rowWidth = 0;
            row.forEach((idx, i) => {
                rowWidth += itemWidths[idx] + (i > 0 ? legendItemGap : 0);
            });
            return { indices: row, width: rowWidth };
        });
        if (leftConfig !== undefined && leftConfig !== null) {
            if (leftConfig === 'center') {
                legendStartX = 10;
            }
            else if (leftConfig === 'left') {
                legendStartX = 10;
            }
            else if (leftConfig === 'right') {
                legendStartX = 10;
            }
            else {
                legendStartX = parseLength(leftConfig, rect.width, 10);
            }
        }
        else if (rightConfig !== undefined && rightConfig !== null) {
            legendStartX = 10;
        }
        else {
            legendStartX = 10;
        }
        const totalLegendHeight = rowCount * legendIconHeight + (rowCount - 1) * rowGap;
        if (topConfig !== undefined && topConfig !== null) {
            if (topConfig === 'top') {
                legendStartY = 10;
            }
            else if (topConfig === 'middle') {
                legendStartY = (rect.height - totalLegendHeight) / 2;
            }
            else if (topConfig === 'bottom') {
                legendStartY = rect.height - totalLegendHeight - 10;
            }
            else {
                legendStartY = parseLength(topConfig, rect.height, 10);
            }
        }
        else if (bottomConfig !== undefined && bottomConfig !== null) {
            if (bottomConfig === 'bottom') {
                legendStartY = rect.height - totalLegendHeight - 10;
            }
            else {
                const bottomValue = parseLength(bottomConfig, rect.height, 10);
                legendStartY = rect.height - totalLegendHeight - bottomValue;
            }
        }
        else {
            legendStartY = rect.height - totalLegendHeight - 10;
        }
        rowData.forEach((row, rowIndex) => {
            const rowY = legendStartY + rowIndex * (legendIconHeight + rowGap) + legendIconHeight / 2;
            let currentX = legendStartX;
            if (leftConfig === 'center' || (!leftConfig && !rightConfig)) {
                currentX = (rect.width - row.width) / 2;
            }
            else if (leftConfig === 'right') {
                currentX = rect.width - row.width - 10;
            }
            row.indices.forEach((itemIndex) => {
                const legendItem = legendItems[itemIndex];
                const fillStyle = createLegendFill(ctx, legendItem.color, currentX, rowY, legendIconWidth, legendIconHeight);
                const visible = isVisible(legendItem.label);
                ctx.save();
                ctx.globalAlpha = visible ? 1 : 0.4;
                bindLegendIcon(ctx, legendIcon, currentX, rowY, legendIconWidth, legendIconHeight, fillStyle);
                ctx.fillStyle = legendTextColor;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(legendItem.label, currentX + legendIconWidth + legendLabelSpacing, rowY);
                ctx.restore();
                hitBoxes.push({
                    x: currentX - 4,
                    y: rowY - legendIconHeight / 2 - 4,
                    w: itemWidths[itemIndex] + 8,
                    h: legendIconHeight + 8,
                    kind: 'item',
                    name: legendItem.label
                });
                currentX += itemWidths[itemIndex] + legendItemGap;
            });
        });
    }
    else {
        const totalLegendHeight = legendItems.length * (legendIconHeight + rowGap) - rowGap;
        if (leftConfig !== undefined && leftConfig !== null) {
            if (leftConfig === 'center') {
                legendStartX = (rect.width - itemWidths.reduce((max, width) => Math.max(max, width), -Infinity)) / 2;
            }
            else if (leftConfig === 'left') {
                legendStartX = 10;
            }
            else if (leftConfig === 'right') {
                legendStartX = rect.width - itemWidths.reduce((max, width) => Math.max(max, width), -Infinity) - 10;
            }
            else {
                legendStartX = parseLength(leftConfig, rect.width, 10);
            }
        }
        else if (rightConfig !== undefined && rightConfig !== null) {
            const rightValue = parseLength(rightConfig, rect.width, 10);
            legendStartX = rect.width - itemWidths.reduce((max, width) => Math.max(max, width), -Infinity) - rightValue;
        }
        else {
            legendStartX = 10;
        }
        if (topConfig !== undefined && topConfig !== null) {
            if (topConfig === 'top') {
                legendStartY = 10;
            }
            else if (topConfig === 'middle') {
                legendStartY = (rect.height - totalLegendHeight) / 2;
            }
            else if (topConfig === 'bottom') {
                legendStartY = rect.height - totalLegendHeight - 10;
            }
            else {
                legendStartY = parseLength(topConfig, rect.height, 10);
            }
        }
        else if (bottomConfig !== undefined && bottomConfig !== null) {
            if (bottomConfig === 'bottom') {
                legendStartY = rect.height - totalLegendHeight - 10;
            }
            else {
                const bottomValue = parseLength(bottomConfig, rect.height, 10);
                legendStartY = rect.height - totalLegendHeight - bottomValue;
            }
        }
        else {
            legendStartY = 10;
        }
        legendItems.forEach((legendItem, idx) => {
            const itemY = legendStartY + idx * (legendIconHeight + rowGap) + legendIconHeight / 2;
            const fillStyle = createLegendFill(ctx, legendItem.color, legendStartX, itemY, legendIconWidth, legendIconHeight);
            const visible = isVisible(legendItem.label);
            ctx.save();
            ctx.globalAlpha = visible ? 1 : 0.4;
            bindLegendIcon(ctx, legendIcon, legendStartX, itemY, legendIconWidth, legendIconHeight, fillStyle);
            ctx.fillStyle = legendTextColor;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(legendItem.label, legendStartX + legendIconWidth + legendLabelSpacing, itemY);
            ctx.restore();
            hitBoxes.push({
                x: legendStartX - 4,
                y: itemY - legendIconHeight / 2 - 4,
                w: itemWidths[idx] + 8,
                h: legendIconHeight + 8,
                kind: 'item',
                name: legendItem.label
            });
        });
    }
    ctx.restore();
    return { hitBoxes, pageCount: 1, pageIndex: 0, labels, mode };
};
