import { cell as ref, derive as computed } from '../state';
import type { CanvasLegendControl, EngineContext } from '../types';
import { toCanvasGradient, adjustGradientBrightness, getPrimaryColor, type ColorValue } from '../colors';
import { readPieLabel } from '../../pie/labels/model';
import { fitPieFrame, fitPieText, placePieLabels, type PieFrame, type PieLabelPlacement, type PieRect } from './layout';
import { planPieLegend, type PieLegendEntry } from './legend';
import { readPieAppearance } from '../../pie/appearance/model';
import { depthEasing } from '../easing';

interface PieLabelContent {
    index: number;
    angle: number;
    priority: number;
    width: number;
    height: number;
    lines: { text: string; fontSize: number; color: string; fontWeight: string }[];
}
export function createEngine(context: EngineContext) {
    const props = { get chartConfig() { return context.component.value; } };
    const pie25DRef = context.host, canvasRef = context.canvas;
    const dispatch = (_component: unknown) => context.events;
    let carouselTimer: number | null = null;
    let carouselIndex: number = -1;
    let hoveredIndex: number = -1;
    let selectedIndex: number = -1;
    let drawnSectors: any[] = [];
    const legendControls = ref<CanvasLegendControl[]>([]);
    const legendSelection = new Map<string, boolean>();
    let legendPage = 0, legendSignature = '', legendEntries: PieLegendEntry[] = [];
    let entryProgress = 1, entryRequest: number | null = null;
    const tooltipVisible = ref(false);
    const tooltipX = ref(0);
    const tooltipY = ref(0);
    const tooltipData = ref<{
        name: string;
        value: number;
        percent: string;
        color: string;
    } | null>(null);
    const toolsConfig = computed(() => props.chartConfig.option.pie25D?.tools || {});
    const pieConfig = computed(() => readPieAppearance(props.chartConfig.option.pie25D) as Record<string, any>);
    const tooltipConfig = computed(() => pieConfig.value.tooltip);
    const tooltipStyle = computed(() => {
        const config = tooltipConfig.value;
        return {
            left: `${tooltipX.value + 15}px`,
            top: `${tooltipY.value + 15}px`,
            backgroundColor: config.backgroundColor || 'rgba(0, 0, 0, 0.85)',
            borderWidth: `${config.borderWidth ?? 1}px`,
            borderStyle: 'solid',
            borderColor: config.borderColor || '#000000',
            padding: `${config.padding ?? 5}px`,
            color: config.textColor || '#ffffff',
            fontSize: `${config.fontSize ?? 12}px`
        };
    });
    const containerStyle = computed(() => {
        const bg = toolsConfig.value.backgroundColor;
        return bg ? { backgroundColor: bg } : {};
    });
    const getColorValue = (color: ColorValue, ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) => {
        if (!color)
            return '#5470c6';
        if (!isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2)) {
            return getPrimaryColor(color, '#5470c6');
        }
        const bounds = {
            x: Math.min(x1, x2),
            y: Math.min(y1, y2),
            width: Math.abs(x2 - x1) || 50,
            height: Math.abs(y2 - y1) || 50
        };
        return toCanvasGradient(ctx, color, bounds);
    };
    const adjustColorBrightness = (color: ColorValue, factor: number): ColorValue => {
        return adjustGradientBrightness(color, factor);
    };
    const draw25DPie = () => {
        drawnSectors = [];
        legendControls.value = [];
        if (!canvasRef.value || !pie25DRef.value)
            return;
        const canvas = canvasRef.value;
        const container = pie25DRef.value;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const rect = {
            width: container.clientWidth,
            height: container.clientHeight
        };
        const dpr = window.devicePixelRatio || 1;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, rect.width, rect.height);
        const dataset = props.chartConfig.option.dataset;
        const pie25DConfig = pieConfig.value;
        if (!dataset || !dataset.source || dataset.source.length === 0)
            return;
        const data = dataset.source;
        const dimensions = dataset.dimensions || ['name', 'value'];
        let radius = pie25DConfig.radius ?? 120;
        let innerRadius = Math.min(Math.max(0, radius), Math.max(0, pie25DConfig.innerRadius ?? 0));
        const depth = pie25DConfig.depth ?? 25;
        const tiltAngle = pie25DConfig.angle ?? 45;
        const startAngle = ((pie25DConfig.startAngle ?? -90) - 90) * Math.PI / 180;
        const colors = pie25DConfig.colors?.auxiliary || pie25DConfig.colors || [];
        const labelConfig = readPieLabel(pie25DConfig.label);
        const sectorGap = pie25DConfig.sectorGap || 0;
        const maxSectors = pie25DConfig.maxSectors || 30;
        const variableDepth = pie25DConfig.variableDepth || false;
        const borderConfig = pie25DConfig.border || { show: false, color: 'rgba(255, 255, 255, 0.3)', width: 1 };
        const pieStyle = pie25DConfig.pieStyle || 'pie';
        const yScale = Math.cos(tiltAngle * Math.PI / 180);
        const centerXStr = String(pie25DConfig.centerX ?? '40%');
        const centerYStr = String(pie25DConfig.centerY ?? '50%');
        let centerX = centerXStr.includes('%')
            ? rect.width * parseFloat(centerXStr) / 100
            : parseFloat(centerXStr);
        let centerY = centerYStr.includes('%')
            ? rect.height * parseFloat(centerYStr) / 100
            : parseFloat(centerYStr);
        if (!isFinite(centerX))
            centerX = rect.width * 0.4;
        if (!isFinite(centerY))
            centerY = rect.height * 0.5;
        const legendConfig = props.chartConfig.option.legend || {};
        const signature = JSON.stringify({ mode: legendConfig.selectedMode, selected: legendConfig.selected });
        if (signature !== legendSignature) { legendSelection.clear(); legendSignature = signature; }
        const rows = data.slice(0, maxSectors).map((row: any, index: number) => ({ row, index, name: String(row[dimensions[0]] ?? '') }));
        const available = rows.filter((item: any) => legendSelection.get(item.name) ?? legendConfig.selected?.[item.name] !== false);
        const single = rows.find((item: any) => legendSelection.get(item.name) === true) ?? available.find((item: any) => legendConfig.selected?.[item.name] === true) ?? available[0];
        const selectedNames = new Set((legendConfig.selectedMode === 'single' ? single ? [single] : [] : available).map((item: any) => item.name));
        const limitedData = rows.filter((item: any) => selectedNames.has(item.name));
        const limitedValues = limitedData.map(({ row: item }: any) => {
            const val = item[dimensions[1]];
            return typeof val === 'number' && isFinite(val) ? val : 0;
        });
        const limitedTotal = limitedValues.reduce((sum: number, val: number) => sum + val, 0);
        legendEntries = rows.map(({ row, index, name }: any) => ({ index, name, value: row[dimensions[1]], percent: limitedTotal > 0 ? (row[dimensions[1]] / limitedTotal * 100).toFixed(2) : '0.00', selected: selectedNames.has(name), color: colors[index % colors.length] || '#5470c6' }));
        const title = drawTitle(ctx, rect, pie25DConfig.title);
        const legend = drawLegend(ctx, rect, legendEntries, legendConfig, pie25DConfig, title);
        if (limitedTotal <= 0 || limitedData.length === 0)
            return;
        const gapAngle = (sectorGap * Math.PI) / 180;
        const totalGapAngle = gapAngle * limitedData.length;
        const availableAngle = Math.max(0, Math.PI * 2 - totalGapAngle);
        const angles = limitedValues.map((val: number) => (val / limitedTotal) * availableAngle);
        const maxValue = Math.max(...limitedValues, 1);
        const sectors: any[] = [];
        let currentAngle = startAngle;
        limitedData.forEach(({ row: item, index }: any, at: number) => {
            const sweepAngle = angles[at];
            const colorIndex = index % colors.length;
            const color = colors[colorIndex] || '#5470c6';
            const midAngle = currentAngle + sweepAngle / 2;
            let sectorRadius = radius;
            if (pieStyle === 'rose') {
                const minRadius = innerRadius + (radius - innerRadius) * 0.3;
                sectorRadius = minRadius + (radius - minRadius) * (limitedValues[at] / maxValue);
            }
            let sectorDepth = depth;
            if (variableDepth) {
                const minDepth = depth * 0.1;
                const maxDepthMultiplier = depth * 2;
                const valueRatio = limitedValues[at] / maxValue;
                sectorDepth = minDepth + (maxDepthMultiplier - minDepth) * valueRatio;
            }
            sectors.push({
                index,
                startAngle: currentAngle,
                endAngle: currentAngle + sweepAngle,
                sweepAngle,
                midAngle,
                color,
                name: item[dimensions[0]],
                value: item[dimensions[1]],
                percent: ((item[dimensions[1]] / limitedTotal) * 100).toFixed(2),
                radius: sectorRadius,
                depth: sectorDepth
            });
            currentAngle += sweepAngle + gapAngle;
        });
        const carouselConfig = pie25DConfig.carousel;
        const labels = labelConfig.show ? sectors.map(sector => buildLabel(ctx, sector, labelConfig, Boolean(carouselConfig?.enabled && carouselIndex === sector.index), carouselConfig)) : [];
        const maxDepth = Math.max(...sectors.map(sector => sector.depth)), minDepth = Math.min(...sectors.map(sector => sector.depth));
        const frame = fitPieFrame(rect, { centerX, centerY, radius, innerRadius, depth: maxDepth, topDepth: variableDepth ? maxDepth - minDepth : 0, yScale }, { width: Math.max(0, ...labels.map(label => label.width)), height: Math.max(0, ...labels.map(label => label.height)) }, legend, title);
        const scale = radius > 0 ? frame.radius / radius : 1;
        radius = frame.radius; innerRadius = frame.innerRadius; centerX = frame.centerX; centerY = frame.centerY;
        const entry = Math.max(0, Math.min(1, (depthEasing[pie25DConfig.animation] || depthEasing.linear)(entryProgress)));
        innerRadius *= entry;
        for (const sector of sectors) { sector.radius *= scale * entry; sector.depth *= scale * entry; }
        const minDepthValue = variableDepth ? Math.min(...sectors.map(s => s.depth)) : depth * scale;
        if (variableDepth) {
            sectors.forEach(sector => {
                sector.topOffsetY = sector.depth - minDepthValue;
            });
        }
        const sortedSectors = [...sectors].sort((a, b) => {
            const aMid = a.midAngle;
            const bMid = b.midAngle;
            const aY = Math.sin(aMid);
            const bY = Math.sin(bMid);
            if (Math.abs(aY - bY) > 0.1) {
                return bY - aY;
            }
            if (variableDepth) {
                return b.depth - a.depth;
            }
            return bY - aY;
        });
        sortedSectors.forEach(sector => {
            const isHovered = hoveredIndex === sector.index;
            const isSelected = selectedIndex === sector.index;
            const hoverOffset = (isHovered || isSelected) ? 10 : 0;
            let offsetX = 0;
            let offsetY = 0;
            if (hoverOffset > 0) {
                offsetX = Math.cos(sector.midAngle) * hoverOffset;
                offsetY = Math.sin(sector.midAngle) * hoverOffset * yScale;
            }
            const topOffsetY = variableDepth ? (sector.topOffsetY || 0) : 0;
            const sectorCenterY = centerY - topOffsetY;
            const carouselActive = carouselConfig?.enabled && carouselIndex === sector.index;
            const highlight = carouselActive && carouselConfig.highlightColor !== 'auto' ? carouselConfig.highlightColor : pie25DConfig.colors.selected;
            const color = isSelected || carouselActive ? highlight || sector.color : sector.color;
            drawnSectors.push({ ...sector, color, centerX: centerX + offsetX, centerY: sectorCenterY + offsetY, innerRadius, yScale, row: data[sector.index] });
            drawSectorSide(ctx, centerX + offsetX, sectorCenterY + offsetY, sector.radius, innerRadius, sector.startAngle, sector.sweepAngle, sector.depth, yScale, color, borderConfig);
            drawSectorTop(ctx, centerX + offsetX, sectorCenterY + offsetY, sector.radius, innerRadius, sector.startAngle, sector.sweepAngle, sector.depth, yScale, color, borderConfig);
        });
        const placements = placePieLabels(labels, frame, yScale, Number(labelConfig.lineLength ?? 20));
        for (const placement of placements.filter(label => label.visible)) {
            const label = labels.find(label => label.index === placement.index)!, sector = drawnSectors.find(sector => sector.index === placement.index)!;
            drawLabel(ctx, label, placement, frame, sector, labelConfig, pie25DConfig.labelLine);
        }
    };
    const drawSectorSide = (ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, _innerRadius: number, startAngle: number, sweepAngle: number, depth: number, yScale: number, color: any, borderConfig: any) => {
        const endAngle = startAngle + sweepAngle;
        const rx = radius;
        const ry = radius * yScale;
        const startSin = Math.sin(startAngle);
        const endSin = Math.sin(endAngle);
        if (startSin <= 0 && endSin <= 0 && sweepAngle < Math.PI) {
            return;
        }
        ctx.save();
        const steps = Math.max(30, Math.floor(sweepAngle * 30));
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const angle = startAngle + sweepAngle * t;
            const x = cx + rx * Math.cos(angle);
            const y = cy + ry * Math.sin(angle);
            if (i === 0) {
                ctx.moveTo(x, y);
            }
            else {
                ctx.lineTo(x, y);
            }
        }
        for (let i = steps; i >= 0; i--) {
            const t = i / steps;
            const angle = startAngle + sweepAngle * t;
            const x = cx + rx * Math.cos(angle);
            const y = cy + ry * Math.sin(angle) + depth;
            ctx.lineTo(x, y);
        }
        ctx.closePath();
        const darkColor = adjustColorBrightness(color, 0.5);
        ctx.fillStyle = getColorValue(darkColor, ctx, cx - rx, cy, cx + rx, cy + depth);
        ctx.fill();
        if (borderConfig?.show && (borderConfig.width ?? 1) > 0) {
            ctx.strokeStyle = borderConfig.color || 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = borderConfig.width ?? 1;
            ctx.stroke();
        }
        ctx.restore();
    };
    const drawSectorTop = (ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, innerRadius: number, startAngle: number, sweepAngle: number, _depth: number, yScale: number, color: any, borderConfig: any) => {
        const rx = radius;
        const ry = radius * yScale;
        const innerRx = innerRadius;
        const innerRy = innerRadius * yScale;
        ctx.save();
        ctx.beginPath();
        const startX = cx + rx * Math.cos(startAngle);
        const startY = cy + ry * Math.sin(startAngle);
        ctx.moveTo(startX, startY);
        const steps = Math.max(50, Math.floor(sweepAngle * 30));
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const angle = startAngle + sweepAngle * t;
            const x = cx + rx * Math.cos(angle);
            const y = cy + ry * Math.sin(angle);
            ctx.lineTo(x, y);
        }
        if (innerRadius > 0) {
            for (let i = steps; i >= 0; i--) {
                const t = i / steps;
                const angle = startAngle + sweepAngle * t;
                const x = cx + innerRx * Math.cos(angle);
                const y = cy + innerRy * Math.sin(angle);
                ctx.lineTo(x, y);
            }
        }
        else {
            ctx.lineTo(cx, cy);
        }
        ctx.closePath();
        const midAngle = startAngle + sweepAngle / 2;
        ctx.fillStyle = getColorValue(color, ctx, cx, cy - ry, cx + rx * Math.cos(midAngle), cy + ry * Math.sin(midAngle));
        ctx.fill();
        ctx.save();
        ctx.clip();
        const highlightGradient = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, 0, cx, cy, rx);
        highlightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.4)');
        highlightGradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.1)');
        highlightGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = highlightGradient;
        ctx.fill();
        ctx.restore();
        if (borderConfig?.show && (borderConfig.width ?? 1) > 0) {
            ctx.strokeStyle = borderConfig.color || 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = borderConfig.width ?? 1;
            ctx.stroke();
        }
        else if (!borderConfig?.show) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.lineWidth = 0.5;
            ctx.stroke();
        }
        ctx.restore();
    };
    const buildLabel = (ctx: CanvasRenderingContext2D, sector: any, labelConfig: any, isCarouselActive: boolean, carouselConfig: any): PieLabelContent => {
        const { name, value, percent, color } = sector;
        const fontSize = (value: number) => Math.round(isCarouselActive ? carouselConfig?.labelFontSize ?? 12 : value || 12);
        const getTextColor = (configColor: string, sectorColor: any): string => {
            if (!configColor || configColor === 'auto') {
                if (typeof sectorColor === 'string') {
                    return sectorColor;
                }
                else if (sectorColor && sectorColor.colorStops && sectorColor.colorStops.length > 0) {
                    return sectorColor.colorStops[0].color;
                }
                return '#ffffff';
            }
            return configColor;
        };
        const lines: {
            text: string;
            fontSize: number;
            color: string;
            fontWeight: string;
        }[] = [];
        const layout = labelConfig.layout || 'vertical';
        const isVertical = layout === 'vertical';
        const dimensionConfig = labelConfig.dimension || { show: true, fontSize: 12, color: 'auto', fontWeight: 'normal' };
        if (dimensionConfig.show) {
            lines.push({
                text: String(name ?? ''),
                fontSize: fontSize(dimensionConfig.fontSize),
                color: getTextColor(dimensionConfig.color, color),
                fontWeight: dimensionConfig.fontWeight || 'normal'
            });
        }
        const valueConfig = labelConfig.value || { show: false, fontSize: 12, color: 'auto', fontWeight: 'normal' };
        if (valueConfig.show) {
            lines.push({
                text: String(value),
                fontSize: fontSize(valueConfig.fontSize),
                color: getTextColor(valueConfig.color, color),
                fontWeight: valueConfig.fontWeight || 'normal'
            });
        }
        const percentConfig = labelConfig.percent || { show: true, fontSize: 12, color: 'auto', fontWeight: 'normal' };
        if (percentConfig.show) {
            lines.push({
                text: `${percent}%`,
                fontSize: fontSize(percentConfig.fontSize),
                color: getTextColor(percentConfig.color, color),
                fontWeight: percentConfig.fontWeight || 'normal'
            });
        }
        if (isCarouselActive && carouselConfig?.labelColor) {
            lines.forEach(line => {
                line.color = carouselConfig.labelColor;
            });
        }
        if (!isVertical && lines.length) lines.splice(0, lines.length, { text: lines.map(line => line.text).join(' '), fontSize: Math.round(lines.reduce((sum, line) => sum + line.fontSize, 0) / lines.length), color: lines[0].color, fontWeight: lines[0].fontWeight });
        ctx.save();
        const width = Math.max(0, ...lines.map(line => { ctx.font = `${line.fontWeight} ${line.fontSize}px Arial`; return ctx.measureText(line.text).width; }));
        ctx.restore();
        return { index: sector.index, angle: sector.midAngle, priority: Number(value), lines, width, height: Math.max(0, ...lines.map(line => line.fontSize)) * 1.3 * lines.length };
    };
    const drawLabel = (ctx: CanvasRenderingContext2D, label: PieLabelContent, placement: PieLabelPlacement, frame: PieFrame, sector: any, config: any, lineConfig: any) => {
        if (!label.lines.length) return;
        const left = Math.cos(label.angle) < 0, endX = left ? placement.x + frame.labelWidth : placement.x;
        const edgeX = sector.centerX + sector.radius * Math.cos(label.angle), edgeY = sector.centerY + sector.radius * sector.yScale * Math.sin(label.angle);
        if (config.showLine !== false && (lineConfig?.lineWidth ?? 1) > 0) {
            const length = Math.max(0, Number(config.lineLength ?? 20));
            const midX = Math.max(Math.min(edgeX, endX), Math.min(Math.max(edgeX, endX), edgeX + Math.cos(label.angle) * length));
            ctx.save(); ctx.strokeStyle = lineConfig?.color && lineConfig.color !== 'auto' ? lineConfig.color : getPrimaryColor(sector.color, '#ffffff'); ctx.lineWidth = lineConfig?.lineWidth ?? 1;
            ctx.beginPath(); ctx.moveTo(edgeX, edgeY); ctx.lineTo(midX, placement.y); ctx.lineTo(endX, placement.y); ctx.stroke();
            ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(edgeX, edgeY, 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = left ? 'right' : 'left';
        const scale = Math.min(1, placement.height / label.height), lineHeight = label.height * scale / label.lines.length;
        for (const [index, line] of label.lines.entries()) {
            ctx.font = `${line.fontWeight} ${line.fontSize * scale}px Arial`; ctx.fillStyle = line.color;
            const text = fitPieText(line.text, Math.max(0, frame.labelWidth - 4), value => ctx.measureText(value).width);
            ctx.fillText(text, left ? endX - 2 : endX + 2, placement.y + (index - (label.lines.length - 1) / 2) * lineHeight);
        }
        ctx.restore();
    };
    const drawLegend = (ctx: CanvasRenderingContext2D, rect: { width: number; height: number }, entries: PieLegendEntry[], legendConfig: any, pie: any, title?: PieRect): PieRect | undefined => {
        if (legendConfig.show === false || !entries.length) return;
        ctx.save();
        const plan = planPieLegend(rect, entries, pie, legendConfig, legendPage, ctx, title);
        legendPage = plan.page;
        const textColor = legendConfig.textStyle?.color || '#ffffff';
        ctx.font = `${legendConfig.textStyle?.fontWeight || 'normal'} ${plan.fontSize}px Arial`;
        for (const item of plan.items) {
            ctx.save(); ctx.globalAlpha = item.entry.selected ? 1 : 0.35;
            const centerY = item.y + item.height / 2;
            ctx.fillStyle = getColorValue(item.entry.color as ColorValue, ctx, item.x, centerY - plan.iconHeight / 2, item.x + plan.iconWidth, centerY + plan.iconHeight / 2);
            ctx.beginPath(); ctx.roundRect(item.x, centerY - plan.iconHeight / 2, plan.iconWidth, plan.iconHeight, 2); ctx.fill();
            let x = item.x + plan.iconWidth + 6;
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            for (const [index, text] of item.pieces.entries()) {
                ctx.fillStyle = index === 0 ? textColor : pie.legendShowValue && index === 1 ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.6)';
                ctx.fillText(text, x, centerY); x += item.widths[index] + 8;
            }
            ctx.restore();
        }
        legendControls.value = plan.items.map(item => ({
            key: 'item-' + item.entry.index, label: '图例 ' + item.entry.name,
            description: item.entry.name + ' 数值 ' + item.entry.value + (item.entry.selected ? ' 占比 ' + item.entry.percent + '%' : ' 已隐藏'),
            x: item.x, y: item.y, width: item.width, height: item.height, pressed: item.entry.selected, disabled: legendConfig.selectedMode === false
        }));
        if (plan.previous && plan.next) {
            ctx.fillStyle = textColor; ctx.font = '12px Arial'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
            ctx.fillText('‹', plan.previous.x + plan.previous.width / 2, plan.previous.y + 10);
            ctx.fillText((plan.page + 1) + '/' + plan.pageCount, plan.rect.x + plan.rect.width / 2, plan.previous.y + 10);
            ctx.fillText('›', plan.next.x + plan.next.width / 2, plan.next.y + 10);
            legendControls.value.push(
                { key: 'previous', label: '上一页图例', description: '上一页图例', ...plan.previous, disabled: plan.page === 0 },
                { key: 'next', label: '下一页图例', description: '下一页图例', ...plan.next, disabled: plan.page === plan.pageCount - 1 }
            );
        }
        ctx.restore();
        return plan.rect;
    };
    const activateLegend = (key: string) => {
        if (key === 'previous' || key === 'next') { legendPage += key === 'previous' ? -1 : 1; renderChart(); return; }
        const config = props.chartConfig.option.legend || {}, entry = legendEntries.find(item => 'item-' + item.index === key);
        if (!entry || config.selectedMode === false) return;
        if (config.selectedMode === 'single') for (const item of legendEntries) legendSelection.set(item.name, item.name === entry.name);
        else legendSelection.set(entry.name, !entry.selected);
        hoveredIndex = -1; selectedIndex = -1; tooltipVisible.value = false; tooltipData.value = null;
        renderChart();
    };
    const drawTitle = (ctx: CanvasRenderingContext2D, rect: {
        width: number;
        height: number;
    }, titleConfig: any): PieRect | undefined => {
        if (!titleConfig || !titleConfig.show)
            return;
        ctx.save();
        const text = String(titleConfig.text ?? '');
        const fontSize = Math.max(1, Math.min(titleConfig.fontSize ?? 24, rect.height / 3));
        const fontWeight = titleConfig.fontWeight || 'normal';
        const color = titleConfig.color || '#bcd3eb';
        const position = titleConfig.position || 'left';
        const left = titleConfig.left ?? 30;
        const top = Math.max(0, Math.min(titleConfig.top ?? 15, rect.height - fontSize * 1.3));
        ctx.font = `${fontWeight} ${fontSize}px Arial`;
        ctx.fillStyle = color;
        ctx.textBaseline = 'top';
        let x = left;
        if (position === 'center') {
            ctx.textAlign = 'center';
            x = rect.width / 2;
        }
        else if (position === 'right') {
            ctx.textAlign = 'right';
            x = rect.width - left;
        }
        else {
            ctx.textAlign = 'left';
            x = left;
        }
        x = Math.max(0, Math.min(rect.width, x));
        const maxWidth = position === 'center' ? Math.min(x, rect.width - x) * 2 : position === 'right' ? x : rect.width - x;
        const fitted = fitPieText(text, maxWidth, value => ctx.measureText(value).width), metrics = ctx.measureText(fitted);
        const leftInk = metrics.actualBoundingBoxLeft ?? (position === 'center' ? metrics.width / 2 : position === 'right' ? metrics.width : 0);
        const rightInk = metrics.actualBoundingBoxRight ?? metrics.width - leftInk;
        const ascent = metrics.actualBoundingBoxAscent ?? 0, descent = metrics.actualBoundingBoxDescent ?? fontSize * 1.3;
        const drawX = Math.max(leftInk, Math.min(rect.width - rightInk, x)), drawY = Math.max(ascent, Math.min(rect.height - descent, top));
        ctx.fillText(fitted, drawX, drawY);
        ctx.restore();
        return { x: drawX - leftInk, y: drawY - ascent, width: leftInk + rightInk, height: Math.max(fontSize * 1.3, ascent + descent) };
    };
    const renderChart = () => {
        draw25DPie();
    };
    const startCarousel = () => {
        const carouselConfig = pieConfig.value.carousel;
        if (!carouselConfig?.enabled)
            return;
        stopCarousel();
        const dataset = props.chartConfig.option.dataset;
        if (!dataset?.source?.length)
            return;
        const interval = (carouselConfig.interval || 2) * 1000;
        renderChart();
        carouselIndex = legendEntries.find(entry => entry.selected)?.index ?? -1;
        renderChart();
        carouselTimer = context.clock.interval(() => {
            const visible = legendEntries.filter(entry => entry.selected);
            const current = visible.findIndex(entry => entry.index === carouselIndex);
            carouselIndex = visible[(current + 1) % visible.length]?.index ?? -1;
            selectedIndex = carouselIndex;
            renderChart();
        }, interval);
    };
    const stopCarousel = () => {
        if (carouselTimer !== null) {
            context.clock.clearInterval(carouselTimer);
            carouselTimer = null;
        }
        carouselIndex = -1;
    };
    const startEntry = () => {
        const config = pieConfig.value;
        if (config.animation === 'none') { entryProgress = 1; return; }
        entryProgress = 0;
        const started = context.clock.now(), duration = Math.max(1, Number(config.animationDuration ?? 10)) * 100;
        const tick = (time: number) => {
            entryRequest = null;
            entryProgress = Math.min(1, (time - started) / duration);
            renderChart();
            if (entryProgress < 1) entryRequest = context.clock.request(tick);
        };
        renderChart();
        entryRequest = context.clock.request(tick);
    };
    const stop = () => {
        if (entryRequest !== null) context.clock.cancel(entryRequest);
        entryRequest = null; entryProgress = 1;
        stopCarousel();
    };
    const start = () => { entryProgress = 1; startCarousel(); startEntry(); };
    const getColorString = (color: any): string => {
        return getPrimaryColor(color, '#5470c6');
    };
    const sectorAt = (x: number, y: number) => [...drawnSectors].reverse().find(sector => {
        if (Math.abs(sector.yScale) < 1e-6) return false;
        const dx = x - sector.centerX, dy = (y - sector.centerY) / sector.yScale;
        const distance = Math.hypot(dx, dy), tau = Math.PI * 2;
        const angle = ((Math.atan2(dy, dx) - sector.startAngle) % tau + tau) % tau;
        return distance >= sector.innerRadius && distance <= sector.radius && angle <= sector.sweepAngle;
    });
    const mousePoint = (event: MouseEvent) => {
        const rect = canvasRef.value!.getBoundingClientRect();
        return { x: (event.clientX - rect.left) * pie25DRef.value!.clientWidth / rect.width, y: (event.clientY - rect.top) * pie25DRef.value!.clientHeight / rect.height };
    };
    const showTooltip = (sector: any, point: { x: number; y: number }) => {
        tooltipVisible.value = Boolean(sector) && tooltipConfig.value.show !== false;
        tooltipData.value = sector ? { name: sector.name ?? '', value: sector.value, percent: sector.percent, color: getColorString(sector.color) } : null;
        tooltipX.value = point.x; tooltipY.value = point.y;
    };
    const handleMouseMove = (event: MouseEvent) => {
        if (!canvasRef.value || !pie25DRef.value) return;
        const point = mousePoint(event), sector = sectorAt(point.x, point.y);
        hoveredIndex = sector?.index ?? -1;
        canvasRef.value.style.cursor = sector ? 'pointer' : 'default';
        if ((tooltipConfig.value.trigger || 'hover') === 'hover') showTooltip(sector, point);
        renderChart();
    };
    const handleClick = (event: MouseEvent) => {
        if (!canvasRef.value || !pie25DRef.value) return;
        const sector = drawnSectors.find(sector => sector.index === hoveredIndex);
        if (sector) {
            selectedIndex = selectedIndex === hoveredIndex ? -1 : hoveredIndex;
            const baseEvents = dispatch(props.chartConfig) as any, clickHandler = baseEvents?.click || baseEvents?.['Pie25D:click'];
            clickHandler?.({ name: sector.name ?? '', value: sector.value, percent: Number(sector.percent), dataIndex: sector.index, row: sector.row });
        }
        if ((tooltipConfig.value.trigger || 'hover') === 'click') showTooltip(sector, mousePoint(event));
        renderChart();
    };
    const handleMouseLeave = () => {
        hoveredIndex = -1;
        const trigger = tooltipConfig.value.trigger || 'hover';
        if (trigger === 'hover') {
            tooltipVisible.value = false;
            tooltipData.value = null;
        }
        if (canvasRef.value) {
            canvasRef.value.style.cursor = 'default';
        }
        renderChart();
    };
    return { tooltipVisible, tooltipData, tooltipStyle, tooltipConfigComputed: tooltipConfig, render: renderChart, reset: () => { drawnSectors = []; legendControls.value = []; hoveredIndex = -1; selectedIndex = -1; tooltipVisible.value = false; tooltipData.value = null; }, move: handleMouseMove, leave: handleMouseLeave, click: handleClick, hit: () => null, start, stop, tools: toolsConfig, containerStyle, legendControls, activateLegend };
}
