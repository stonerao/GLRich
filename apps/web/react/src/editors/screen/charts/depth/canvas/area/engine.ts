import { cell as ref, derive as computed, readCell as unref } from '../state';
import type { CanvasLegendControl, EngineContext } from '../types';
import { finiteExtent, finiteSegments, numeric } from '../numeric';
import { color as colorTool } from 'echarts/core';
import { adjustBrightness, getPrimaryColor, isGradientColor, readCanvasColor, toCanvasGradient, type ColorValue } from '../colors';
import { readConicPaint } from '../conic';
import { areaPalette, readAreaBasic } from '../../area/model';
export interface TooltipItem {
    name: string;
    value: number;
    color: string;
    suffix?: string;
}
export interface TooltipData {
    category: string;
    items: TooltipItem[];
}
interface ChartAreaInfo {
    padding: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    };
    chartWidth: number;
    chartHeight: number;
    categoryCount: number;
    pointWidth: number;
}
interface LegendHitBox {
    x: number;
    y: number;
    width: number;
    height: number;
    name: string;
}
interface SeriesData {
    name: string;
    values: number[];
    color: ColorValue;
    config: any;
}
export function createEngine(context: EngineContext) {
    const { component: chartConfig, host: area25DRef, canvas: canvasRef, tooltip: tooltipRef } = context;
    const legendVisible = ref<Set<string>>(new Set());
    const legendControls = ref<CanvasLegendControl[]>([]);
    let knownSeries: string[] = [];
    let knownLegendSettings = '';
    let pickPoints: { x: number; y: number; dataIndex: number; seriesIndex: number }[] = [];
    const tooltipVisible = ref(false);
    const tooltipPosition = ref({ x: 0, y: 0 });
    const tooltipData = ref<TooltipData>({ category: '', items: [] });
    const hoveredCategoryIndex = ref<number>(-1);
    let chartAreaInfo: ChartAreaInfo = {
        padding: { left: 0, top: 0, right: 0, bottom: 0 },
        chartWidth: 0,
        chartHeight: 0,
        categoryCount: 0,
        pointWidth: 0
    };
    const categoryAt = (x: number) => {
        const { padding, categoryCount, pointWidth } = chartAreaInfo;
        return categoryCount > 0 && pointWidth > 0 ? Math.max(0, Math.min(categoryCount - 1, Math.round((x - padding.left) / pointWidth))) : -1;
    };
    let legendHitBoxes: LegendHitBox[] = [];
    let currentChartData: {
        categories: string[];
        seriesData: SeriesData[];
        minValue: number;
        maxValue: number;
    } = { categories: [], seriesData: [], minValue: 0, maxValue: 0 };
    const tooltipConfigComputed = computed(() => {
        const cfg = unref(chartConfig);
        return readAreaBasic(cfg?.option?.area25D).tooltip;
    });
    const tooltipStyle = computed(() => {
        const cfg = tooltipConfigComputed.value;
        return {
            left: tooltipPosition.value.x + 'px',
            top: tooltipPosition.value.y + 'px',
            background: cfg.backgroundColor || 'rgba(0, 0, 0, 0.85)',
            borderWidth: (cfg.borderWidth ?? 1) + 'px',
            borderColor: cfg.borderColor || '#000000',
            borderStyle: 'solid',
            padding: (cfg.padding ?? 8) + 'px',
            color: cfg.textColor || '#ffffff',
            fontSize: (cfg.fontSize || 12) + 'px'
        };
    });
    const parseLength = (value: any, total: number, defaultValue: number): number => {
        if (typeof value === 'number')
            return value;
        if (typeof value === 'string') {
            if (value.endsWith('%')) {
                return (parseFloat(value) / 100) * total;
            }
            return parseFloat(value) || defaultValue;
        }
        return defaultValue;
    };
    const buildNiceTicks = (min: number, max: number, maxTicks: number = 7): {
        min: number;
        max: number;
        ticks: number[];
    } => {
        const range = max - min || 1;
        const roughStep = range / (maxTicks - 1) || range;
        const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep))) || Number.MIN_VALUE;
        const residual = roughStep / magnitude;
        let niceStep: number;
        if (residual <= 1.5)
            niceStep = magnitude;
        else if (residual <= 3)
            niceStep = 2 * magnitude;
        else if (residual <= 7)
            niceStep = 5 * magnitude;
        else
            niceStep = 10 * magnitude;
        const niceMin = Math.floor(min / niceStep) * niceStep;
        const niceMax = Math.ceil(max / niceStep) * niceStep;
        const ticks: number[] = [];
        const precision = Math.max(3, -Math.floor(Math.log10(niceStep)));
        for (let i = 0; i < 100; i++) {
            const value = niceMin + i * niceStep;
            if (value > niceMax + niceStep * 0.5) break;
            const tick = Number(precision <= 100 && Math.abs(value) < 1e21 ? value.toFixed(precision) : value.toPrecision(17));
            if (!ticks.length || tick > ticks[ticks.length - 1]) ticks.push(tick);
        }
        return { min: niceMin, max: niceMax, ticks };
    };
    const pointExtent = (points: { y: number }[], baseline?: number) => {
        let top = baseline ?? Infinity, bottom = baseline ?? -Infinity;
        for (const point of points) { top = Math.min(top, point.y); bottom = Math.max(bottom, point.y); }
        return { top, bottom };
    };
    const draw25DArea = (ctx: CanvasRenderingContext2D, points: {
        x: number;
        y: number;
    }[], baseY: number, color: ColorValue, opacity: number, depth: number, angle: number, smooth: boolean) => {
        if (points.length < 2)
            return;
        const offsetX = depth * Math.cos(angle);
        const offsetY = -depth * Math.sin(angle);
        const primary = getPrimaryColor(color);
        const { top, bottom } = pointExtent(points, baseY);
        const bounds = { x: points[0].x, y: top, width: points[points.length - 1].x - points[0].x, height: bottom - top };
        const gradient = ctx.createLinearGradient(0, points[0].y, 0, baseY);
        gradient.addColorStop(0, adjustColorOpacity(primary, opacity));
        gradient.addColorStop(1, adjustColorOpacity(primary, opacity * 0.3));
        ctx.save();
        ctx.fillStyle = adjustColorOpacity(adjustColorBrightness(primary, 0.7), opacity * 0.8);
        ctx.beginPath();
        const lastPoint = points[points.length - 1];
        ctx.moveTo(lastPoint.x, lastPoint.y);
        ctx.lineTo(lastPoint.x + offsetX, lastPoint.y + offsetY);
        ctx.lineTo(lastPoint.x + offsetX, baseY + offsetY);
        ctx.lineTo(lastPoint.x, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.fillStyle = adjustColorOpacity(adjustColorBrightness(primary, 1.2), 0.9);
        ctx.beginPath();
        if (smooth && points.length > 2) {
            ctx.moveTo(points[0].x, points[0].y);
            for (let i = 0; i < points.length - 1; i++) {
                const cp1x = points[i].x + (points[i + 1].x - points[i].x) / 3;
                const cp1y = points[i].y;
                const cp2x = points[i + 1].x - (points[i + 1].x - points[i].x) / 3;
                const cp2y = points[i + 1].y;
                ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, points[i + 1].x, points[i + 1].y);
            }
            for (let i = points.length - 1; i >= 0; i--) {
                if (i === points.length - 1) {
                    ctx.lineTo(points[i].x + offsetX, points[i].y + offsetY);
                }
                else {
                    const cp1x = points[i + 1].x + offsetX - (points[i + 1].x - points[i].x) / 3;
                    const cp1y = points[i + 1].y + offsetY;
                    const cp2x = points[i].x + offsetX + (points[i + 1].x - points[i].x) / 3;
                    const cp2y = points[i].y + offsetY;
                    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, points[i].x + offsetX, points[i].y + offsetY);
                }
            }
        }
        else {
            points.forEach((p, i) => {
                if (i === 0)
                    ctx.moveTo(p.x, p.y);
                else
                    ctx.lineTo(p.x, p.y);
            });
            for (let i = points.length - 1; i >= 0; i--) {
                ctx.lineTo(points[i].x + offsetX, points[i].y + offsetY);
            }
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.save();
        const isGradient = Boolean(readConicPaint(color)) || isGradientColor(readCanvasColor(color));
        ctx.fillStyle = isGradient ? toCanvasGradient(ctx, color, bounds) : gradient;
        if (isGradient) ctx.globalAlpha *= opacity;
        ctx.beginPath();
        if (smooth && points.length > 2) {
            ctx.moveTo(points[0].x, baseY);
            ctx.lineTo(points[0].x, points[0].y);
            for (let i = 0; i < points.length - 1; i++) {
                const cp1x = points[i].x + (points[i + 1].x - points[i].x) / 3;
                const cp1y = points[i].y;
                const cp2x = points[i + 1].x - (points[i + 1].x - points[i].x) / 3;
                const cp2y = points[i + 1].y;
                ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, points[i + 1].x, points[i + 1].y);
            }
            ctx.lineTo(points[points.length - 1].x, baseY);
        }
        else {
            ctx.moveTo(points[0].x, baseY);
            points.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.lineTo(points[points.length - 1].x, baseY);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    };
    const drawLine = (ctx: CanvasRenderingContext2D, points: {
        x: number;
        y: number;
    }[], color: ColorValue, lineWidth: number, smooth: boolean) => {
        if (points.length < 2)
            return;
        ctx.save();
        const { top, bottom } = pointExtent(points);
        ctx.strokeStyle = toCanvasGradient(ctx, color, { x: points[0].x, y: top, width: points[points.length - 1].x - points[0].x, height: bottom - top });
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        if (smooth && points.length > 2) {
            ctx.moveTo(points[0].x, points[0].y);
            for (let i = 0; i < points.length - 1; i++) {
                const cp1x = points[i].x + (points[i + 1].x - points[i].x) / 3;
                const cp1y = points[i].y;
                const cp2x = points[i + 1].x - (points[i + 1].x - points[i].x) / 3;
                const cp2y = points[i + 1].y;
                ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, points[i + 1].x, points[i + 1].y);
            }
        }
        else {
            points.forEach((p, i) => {
                if (i === 0)
                    ctx.moveTo(p.x, p.y);
                else
                    ctx.lineTo(p.x, p.y);
            });
        }
        ctx.stroke();
        ctx.restore();
    };
    const drawPoints = (ctx: CanvasRenderingContext2D, points: {
        x: number;
        y: number;
    }[], color: ColorValue, size: number, style: string = 'circle') => {
        ctx.save();
        points.forEach(p => {
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            if (style === 'rect') {
                ctx.rect(p.x - size / 2 - 1, p.y - size / 2 - 1, size + 2, size + 2);
            }
            else {
                ctx.arc(p.x, p.y, size / 2 + 1, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.fillStyle = toCanvasGradient(ctx, color, { x: p.x - size / 2, y: p.y - size / 2, width: size, height: size });
            ctx.beginPath();
            if (style === 'rect') {
                ctx.rect(p.x - size / 2, p.y - size / 2, size, size);
            }
            else {
                ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
            }
            ctx.fill();
        });
        ctx.restore();
    };
    const adjustColorOpacity = (color: string, opacity: number): string => {
        return colorTool.modifyAlpha(color, (colorTool.parse(color)?.[3] ?? 1) * opacity);
    };
    const adjustColorBrightness = (color: string, factor: number): string => {
        return colorTool.modifyAlpha(adjustBrightness(color, factor), colorTool.parse(color)?.[3] ?? 1);
    };
    const drawHoverHighlight = (ctx: CanvasRenderingContext2D, categoryIndex: number, padding: any, chartHeight: number, pointWidth: number) => {
        if (categoryIndex < 0)
            return;
        const x = padding.left + categoryIndex * pointWidth;
        const highlightWidth = pointWidth * 0.8;
        const highlightX = x - highlightWidth / 2;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(highlightX, padding.top, highlightWidth, chartHeight);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(highlightX, padding.top, highlightWidth, chartHeight);
        ctx.restore();
    };
    const bindChart = () => {
        legendHitBoxes = [];
        legendControls.value = [];
        pickPoints = [];
        if (!canvasRef.value || !area25DRef.value)
            return;
        const canvas = canvasRef.value;
        const container = area25DRef.value;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const containerWidth = container.clientWidth;
        const containerHeight = container.clientHeight;
        if (containerWidth <= 0 || containerHeight <= 0)
            return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = containerWidth * dpr;
        canvas.height = containerHeight * dpr;
        canvas.style.cssText = `width: ${containerWidth}px; height: ${containerHeight}px; display: block; position: absolute; top: 0; left: 0; pointer-events: auto;`;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, containerWidth, containerHeight);
        const rect = { width: containerWidth, height: containerHeight };
        const cfg = unref(chartConfig);
        const dataset = cfg?.option?.dataset;
        const area25DConfig = readAreaBasic(cfg?.option?.area25D) as Record<string, any>;
        const rawGridConfig = cfg?.option?.grid || {};
        const gridConfig = Array.isArray(rawGridConfig) ? (rawGridConfig[0] || {}) : rawGridConfig;
        const rawXAxis = cfg?.option?.xAxis;
        const xAxisConfig = Array.isArray(rawXAxis) ? (rawXAxis[0] || {}) : (rawXAxis || {});
        const rawYAxis = cfg?.option?.yAxis;
        const yAxisConfig = Array.isArray(rawYAxis) ? (rawYAxis[0] || {}) : (rawYAxis || {});
        const legendConfig = cfg?.option?.legend || {};
        if (!dataset || !Array.isArray(dataset.source) || dataset.source.length === 0)
            return;
        const data = dataset.source;
        const dimensions = Array.isArray(dataset.dimensions) && dataset.dimensions.length >= 2
            ? dataset.dimensions
            : Object.keys(data[0] || {});
        const categoryField = dimensions[0];
        const valueFields = dimensions.slice(1);
        const categories = data.map((item: any) => String(item?.[categoryField] ?? ''));
        const seriesConfigs = area25DConfig.series || [];
        const defaultColors = Array.isArray(area25DConfig.colors) && area25DConfig.colors.length ? area25DConfig.colors : areaPalette;
        const metricCfgMap = cfg?.option?._metricCfgMap || {};
        const seriesData: SeriesData[] = valueFields.map((field: string, idx: number) => {
            const seriesCfg = seriesConfigs[idx] || {};
            const values = data.map((item: any) => numeric(item?.[field]));
            const seriesColor = defaultColors[idx % defaultColors.length];
            const metricCfg = metricCfgMap[field] || {};
            const displayName = metricCfg.alias || field;
            return {
                name: displayName,
                values,
                color: seriesColor,
                config: seriesCfg
            };
        });
        const currentSeriesNames = seriesData.map(s => s.name);
        const existingNames = knownSeries;
        const namesChanged = currentSeriesNames.length !== existingNames.length ||
            !currentSeriesNames.every(name => knownSeries.includes(name));
        const legendSettings = JSON.stringify([legendConfig.selectedMode, legendConfig.selected]);
        if (!knownSeries.length || namesChanged || knownLegendSettings !== legendSettings) {
            knownSeries = [...currentSeriesNames];
            knownLegendSettings = legendSettings;
            legendVisible.value.clear();
            const selected = legendConfig.selected || {};
            const initial = currentSeriesNames.filter(name => selected[name] !== false);
            (legendConfig.selectedMode === 'single' ? initial.slice(0, 1) : initial).forEach(name => legendVisible.value.add(name));
        }
        const extent = finiteExtent(seriesData.filter(s => legendVisible.value.has(s.name)).map(s => s.values));
        const dataMin = extent?.min ?? 0;
        const dataMax = extent?.max ?? 100;
        let axisMin = dataMin;
        let axisMax = dataMax;
        if (yAxisConfig?.min !== undefined && yAxisConfig.min !== 'auto' && yAxisConfig.min !== '') {
            const configMin = typeof yAxisConfig.min === 'number' ? yAxisConfig.min : parseFloat(yAxisConfig.min);
            if (Number.isFinite(configMin)) {
                axisMin = configMin;
            }
        }
        else {
            axisMin = Math.min(0, dataMin);
        }
        if (yAxisConfig?.max !== undefined && yAxisConfig.max !== 'auto' && yAxisConfig.max !== '') {
            const configMax = typeof yAxisConfig.max === 'number' ? yAxisConfig.max : parseFloat(yAxisConfig.max);
            if (Number.isFinite(configMax)) {
                axisMax = configMax;
            }
        }
        if (axisMax <= axisMin) {
            axisMax = axisMin + 1;
        }
        const ticksResult = buildNiceTicks(axisMin, axisMax);
        const finalAxisMin = ticksResult.min;
        const finalAxisMax = ticksResult.max;
        const axisRange = finalAxisMax - finalAxisMin || 1;
        currentChartData = { categories, seriesData, minValue: finalAxisMin, maxValue: finalAxisMax };
        const padding = {
            top: parseLength(gridConfig.top, rect.height, 60),
            right: parseLength(gridConfig.right, rect.width, rect.width * 0.15),
            bottom: parseLength(gridConfig.bottom, rect.height, 60),
            left: parseLength(gridConfig.left, rect.width, rect.width * 0.08)
        };
        const chartWidth = Math.max(rect.width - padding.left - padding.right, 0);
        const chartHeight = Math.max(rect.height - padding.top - padding.bottom, 0);
        if (chartWidth <= 0 || chartHeight <= 0)
            return;
        const categoryCount = categories.length;
        const pointWidth = categoryCount > 1 ? chartWidth / (categoryCount - 1) : chartWidth;
        chartAreaInfo = { padding, chartWidth, chartHeight, categoryCount, pointWidth };
        const depth = area25DConfig.depth !== undefined ? area25DConfig.depth : 8;
        const angle = ((area25DConfig.angle !== undefined ? area25DConfig.angle : 60) * Math.PI) / 180;
        const baseY = padding.top + chartHeight;
        if (yAxisConfig?.splitLine?.show !== false) {
            ctx.save();
            ctx.strokeStyle = yAxisConfig?.splitLine?.lineStyle?.color || 'rgba(255, 255, 255, 0.1)';
            ctx.lineWidth = yAxisConfig?.splitLine?.lineStyle?.width || 1;
            const lineType = yAxisConfig?.splitLine?.lineStyle?.type;
            if (lineType === 'dashed') {
                ctx.setLineDash([5, 5]);
            }
            else if (lineType === 'dotted') {
                ctx.setLineDash([2, 2]);
            }
            ticksResult.ticks.forEach((tick: number) => {
                const y = padding.top + chartHeight - ((tick - finalAxisMin) / axisRange) * chartHeight;
                ctx.beginPath();
                ctx.moveTo(padding.left, y);
                ctx.lineTo(padding.left + chartWidth, y);
                ctx.stroke();
            });
            ctx.restore();
        }
        if (xAxisConfig?.splitLine?.show === true) {
            ctx.save();
            ctx.strokeStyle = xAxisConfig?.splitLine?.lineStyle?.color || 'rgba(255, 255, 255, 0.1)';
            ctx.lineWidth = xAxisConfig?.splitLine?.lineStyle?.width || 1;
            const lineType = xAxisConfig?.splitLine?.lineStyle?.type;
            if (lineType === 'dashed') {
                ctx.setLineDash([5, 5]);
            }
            else if (lineType === 'dotted') {
                ctx.setLineDash([2, 2]);
            }
            categories.forEach((_: string, idx: number) => {
                const x = padding.left + idx * pointWidth;
                ctx.beginPath();
                ctx.moveTo(x, padding.top);
                ctx.lineTo(x, padding.top + chartHeight);
                ctx.stroke();
            });
            ctx.restore();
        }
        if (xAxisConfig?.show !== false && xAxisConfig?.axisLine?.show !== false) {
            ctx.save();
            ctx.strokeStyle = xAxisConfig?.axisLine?.lineStyle?.color || 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = xAxisConfig?.axisLine?.lineStyle?.width || 1;
            ctx.beginPath();
            ctx.moveTo(padding.left, baseY);
            ctx.lineTo(padding.left + chartWidth, baseY);
            ctx.stroke();
            ctx.restore();
        }
        if (yAxisConfig?.show !== false && yAxisConfig?.axisLine?.show !== false) {
            ctx.save();
            ctx.strokeStyle = yAxisConfig?.axisLine?.lineStyle?.color || 'rgba(255, 255, 255, 0.3)';
            ctx.lineWidth = yAxisConfig?.axisLine?.lineStyle?.width || 1;
            ctx.beginPath();
            ctx.moveTo(padding.left, padding.top);
            ctx.lineTo(padding.left, baseY);
            ctx.stroke();
            ctx.restore();
        }
        if (yAxisConfig?.show !== false && yAxisConfig?.axisLabel?.show !== false) {
            ctx.save();
            ctx.fillStyle = yAxisConfig?.axisLabel?.color || 'rgba(255, 255, 255, 0.6)';
            const yFontSize = yAxisConfig?.axisLabel?.fontSize || 11;
            const yFontFamily = yAxisConfig?.axisLabel?.fontFamily || 'Arial';
            ctx.font = `${yFontSize}px ${yFontFamily}`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const yLabelMargin = yAxisConfig?.axisLabel?.margin || 8;
            const yTextWrap = yAxisConfig?.axisLabel?.__textWrap || {
                enabled: false,
                perLine: 6,
                englishMode: 'char',
                vertical: false,
                verticalColumnSize: 6,
                columnGap: 1
            };
            ticksResult.ticks.forEach((tick: number) => {
                const y = padding.top + chartHeight - ((tick - finalAxisMin) / axisRange) * chartHeight;
                const labelText = String(tick);
                const x = padding.left - yLabelMargin;
                if (yTextWrap.vertical) {
                    const columnSize = yTextWrap.verticalColumnSize || 6;
                    const columnGap = yTextWrap.columnGap || 1;
                    const chars = labelText.split('');
                    const columns: string[][] = [];
                    let currentColumn: string[] = [];
                    chars.forEach((char) => {
                        currentColumn.push(char);
                        if (currentColumn.length >= columnSize) {
                            columns.push(currentColumn);
                            currentColumn = [];
                        }
                    });
                    if (currentColumn.length > 0) {
                        columns.push(currentColumn);
                    }
                    const gapWidth = ctx.measureText(' '.repeat(columnGap)).width;
                    const totalWidth = columns.length * yFontSize + (columns.length - 1) * gapWidth;
                    let startX = x - totalWidth + yFontSize / 2;
                    columns.forEach((column, colIdx) => {
                        const colX = startX + colIdx * (yFontSize + gapWidth);
                        column.forEach((char, charIdx) => {
                            ctx.fillText(char, colX, y + charIdx * yFontSize * 1.2 - (column.length - 1) * yFontSize * 0.6);
                        });
                    });
                }
                else if (yTextWrap.enabled) {
                    const perLine = yTextWrap.perLine || 6;
                    const englishMode = yTextWrap.englishMode || 'char';
                    const lines: string[] = [];
                    if (englishMode === 'word') {
                        const words = labelText.split(/\s+/);
                        let currentLine = '';
                        words.forEach((word) => {
                            if (currentLine.length + word.length + 1 <= perLine) {
                                currentLine = currentLine ? currentLine + ' ' + word : word;
                            }
                            else {
                                if (currentLine)
                                    lines.push(currentLine);
                                currentLine = word;
                            }
                        });
                        if (currentLine)
                            lines.push(currentLine);
                    }
                    else {
                        for (let i = 0; i < labelText.length; i += perLine) {
                            lines.push(labelText.substring(i, i + perLine));
                        }
                    }
                    lines.forEach((line, lineIdx) => {
                        ctx.fillText(line, x, y + lineIdx * yFontSize * 1.4 - (lines.length - 1) * yFontSize * 0.7);
                    });
                }
                else {
                    ctx.fillText(labelText, x, y);
                }
            });
            ctx.restore();
        }
        if (xAxisConfig?.show !== false && xAxisConfig?.axisLabel?.show !== false) {
            ctx.save();
            ctx.fillStyle = xAxisConfig?.axisLabel?.color || '#ffffff';
            const xFontSize = xAxisConfig?.axisLabel?.fontSize || 12;
            const xFontFamily = xAxisConfig?.axisLabel?.fontFamily || 'Arial';
            ctx.font = `${xFontSize}px ${xFontFamily}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const xLabelMargin = xAxisConfig?.axisLabel?.margin || 10;
            const xLabelRotate = xAxisConfig?.axisLabel?.rotate || 0;
            const textWrap = xAxisConfig?.axisLabel?.__textWrap || {
                enabled: false,
                perLine: 6,
                englishMode: 'char',
                vertical: false,
                verticalColumnSize: 6,
                columnGap: 1
            };
            let labelInterval = 1;
            if (categories.length > 0 && pointWidth > 0) {
                const avgLabelWidth = categories.reduce((sum: number, cat: string) => {
                    return sum + ctx.measureText(cat).width;
                }, 0) / categories.length;
                const availableWidth = pointWidth * 0.8;
                if (avgLabelWidth > availableWidth) {
                    labelInterval = Math.ceil(avgLabelWidth / availableWidth);
                }
                if (categories.length > 20) {
                    labelInterval = Math.max(labelInterval, Math.ceil(categories.length / 10));
                }
            }
            categories.forEach((cat: string, idx: number) => {
                if (idx % labelInterval !== 0)
                    return;
                const x = padding.left + idx * pointWidth;
                const y = baseY + xLabelMargin;
                if (xLabelRotate !== 0) {
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate((xLabelRotate * Math.PI) / 180);
                    ctx.textAlign = xLabelRotate > 0 ? 'left' : 'right';
                    ctx.fillText(cat, 0, 0);
                    ctx.restore();
                }
                else if (textWrap.vertical) {
                    const columnSize = textWrap.verticalColumnSize || 6;
                    const columnGap = textWrap.columnGap || 1;
                    const chars = cat.split('');
                    const columns: string[][] = [];
                    let currentColumn: string[] = [];
                    chars.forEach((char) => {
                        currentColumn.push(char);
                        if (currentColumn.length >= columnSize) {
                            columns.push(currentColumn);
                            currentColumn = [];
                        }
                    });
                    if (currentColumn.length > 0) {
                        columns.push(currentColumn);
                    }
                    const gapWidth = ctx.measureText(' '.repeat(columnGap)).width;
                    const totalWidth = columns.length * xFontSize + (columns.length - 1) * gapWidth;
                    let startX = x - totalWidth / 2 + xFontSize / 2;
                    columns.forEach((column, colIdx) => {
                        const colX = startX + colIdx * (xFontSize + gapWidth);
                        column.forEach((char, charIdx) => {
                            ctx.fillText(char, colX, y + charIdx * xFontSize * 1.2);
                        });
                    });
                }
                else if (textWrap.enabled) {
                    const perLine = textWrap.perLine || 6;
                    const englishMode = textWrap.englishMode || 'char';
                    const lines: string[] = [];
                    if (englishMode === 'word') {
                        const words = cat.split(/\s+/);
                        let currentLine = '';
                        words.forEach((word) => {
                            if (currentLine.length + word.length + 1 <= perLine) {
                                currentLine = currentLine ? currentLine + ' ' + word : word;
                            }
                            else {
                                if (currentLine)
                                    lines.push(currentLine);
                                currentLine = word;
                            }
                        });
                        if (currentLine)
                            lines.push(currentLine);
                    }
                    else {
                        for (let i = 0; i < cat.length; i += perLine) {
                            lines.push(cat.substring(i, i + perLine));
                        }
                    }
                    lines.forEach((line, lineIdx) => {
                        ctx.fillText(line, x, y + lineIdx * xFontSize * 1.4);
                    });
                }
                else {
                    ctx.fillText(cat, x, y);
                }
            });
            ctx.restore();
        }
        if (yAxisConfig?.show !== false && yAxisConfig?.name) {
            ctx.save();
            const nameStyle = yAxisConfig?.nameTextStyle || {};
            ctx.fillStyle = nameStyle.color || '#bcd3eb';
            ctx.font = `${nameStyle.fontSize || 12}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(yAxisConfig.name, padding.left, padding.top - 10);
            ctx.restore();
        }
        if (xAxisConfig?.show !== false && xAxisConfig?.name) {
            ctx.save();
            const nameStyle = xAxisConfig?.nameTextStyle || {};
            ctx.fillStyle = nameStyle.color || '#bcd3eb';
            ctx.font = `${nameStyle.fontSize || 12}px Arial`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText(xAxisConfig.name, padding.left + chartWidth, baseY + 30);
            ctx.restore();
        }
        if (legendConfig?.show !== false) {
            ctx.save();
            const legendItemHeight = 25;
            const legendItemWidth = 12;
            const legendGap = legendConfig?.itemGap || 15;
            const legendFontSize = legendConfig?.textStyle?.fontSize || 12;
            ctx.font = `${legendFontSize}px ${legendConfig?.textStyle?.fontFamily || 'Arial'}`;
            const legendItemWidths = seriesData.map((s: SeriesData) => {
                const textWidth = ctx.measureText(s.name).width;
                return legendItemWidth + 6 + textWidth;
            });
            const isHorizontal = legendConfig?.orient !== 'vertical';
            let totalLegendWidth = 0;
            let totalLegendHeight = 0;
            if (isHorizontal) {
                totalLegendWidth = legendItemWidths.reduce((sum: number, w: number) => sum + w, 0) + legendGap * (seriesData.length - 1);
                totalLegendHeight = legendItemHeight;
            }
            else {
                totalLegendWidth = legendItemWidths.reduce((max, width) => Math.max(max, width), -Infinity);
                totalLegendHeight = legendItemHeight * seriesData.length;
            }
            const legendLeft = legendConfig?.left;
            const legendRight = legendConfig?.right;
            const legendTop = legendConfig?.top;
            const legendBottom = legendConfig?.bottom;
            let legendX = 0;
            let legendY = 0;
            if (legendLeft === 'left' || legendLeft === 0 || legendLeft === '0') {
                legendX = padding.left;
            }
            else if (legendLeft === 'center') {
                legendX = (rect.width - totalLegendWidth) / 2;
            }
            else if (legendLeft === 'right' || legendRight === 0 || legendRight === '0') {
                legendX = rect.width - padding.right - totalLegendWidth;
            }
            else if (typeof legendLeft === 'number') {
                legendX = legendLeft;
            }
            else if (typeof legendLeft === 'string' && legendLeft.endsWith('%')) {
                legendX = (parseFloat(legendLeft) / 100) * rect.width;
            }
            else if (typeof legendRight === 'number') {
                legendX = rect.width - legendRight - totalLegendWidth;
            }
            else if (typeof legendRight === 'string' && legendRight.endsWith('%')) {
                legendX = rect.width - (parseFloat(legendRight) / 100) * rect.width - totalLegendWidth;
            }
            else {
                legendX = rect.width - padding.right + 10;
            }
            if (legendTop === 'top' || legendTop === 0 || legendTop === '0') {
                legendY = 10;
            }
            else if (legendTop === 'middle' || legendTop === 'center') {
                legendY = (rect.height - totalLegendHeight) / 2;
            }
            else if (legendTop === 'bottom' || legendBottom === 0 || legendBottom === '0') {
                legendY = rect.height - totalLegendHeight - 10;
            }
            else if (typeof legendTop === 'number') {
                legendY = legendTop;
            }
            else if (typeof legendTop === 'string' && legendTop.endsWith('%')) {
                legendY = (parseFloat(legendTop) / 100) * rect.height;
            }
            else if (typeof legendBottom === 'number') {
                legendY = rect.height - legendBottom - totalLegendHeight;
            }
            else if (typeof legendBottom === 'string' && legendBottom.endsWith('%')) {
                legendY = rect.height - (parseFloat(legendBottom) / 100) * rect.height - totalLegendHeight;
            }
            else {
                legendY = padding.top;
            }
            let currentX = legendX;
            let currentY = legendY;
            legendHitBoxes = [];
            seriesData.forEach((series, idx) => {
                const isVisible = legendVisible.value.has(series.name);
                legendHitBoxes.push({
                    x: currentX,
                    y: currentY,
                    width: legendItemWidths[idx],
                    height: legendItemHeight,
                    name: series.name
                });
                ctx.fillStyle = isVisible ? toCanvasGradient(ctx, series.color, { x: currentX, y: currentY + 2, width: legendItemWidth, height: legendItemWidth }) : 'rgba(128, 128, 128, 0.5)';
                ctx.fillRect(currentX, currentY + 2, legendItemWidth, legendItemWidth);
                ctx.fillStyle = isVisible
                    ? (legendConfig?.textStyle?.color || '#ffffff')
                    : 'rgba(128, 128, 128, 0.5)';
                ctx.font = `${legendFontSize}px ${legendConfig?.textStyle?.fontFamily || 'Arial'}`;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(series.name, currentX + legendItemWidth + 6, currentY + legendItemWidth / 2 + 2);
                if (isHorizontal) {
                    currentX += legendItemWidths[idx] + legendGap;
                }
                else {
                    currentY += legendItemHeight;
                }
            });
            legendControls.value = legendHitBoxes.map((box, index) => ({
                key: 'item-' + index, label: '图例 ' + box.name,
                description: box.name + (legendVisible.value.has(box.name) ? ' 已显示' : ' 已隐藏'),
                x: box.x, y: box.y, width: box.width, height: box.height,
                pressed: legendVisible.value.has(box.name), disabled: legendConfig.selectedMode === false
            }));
            ctx.restore();
        }
        const visibleSeries = seriesData.filter(s => legendVisible.value.has(s.name));
        pickPoints = [];
        for (let i = visibleSeries.length - 1; i >= 0; i--) {
            const series = visibleSeries[i];
            const seriesCfg = series.config || {};
            const seriesColor = series.color;
            const smooth = seriesCfg.smooth !== undefined ? seriesCfg.smooth : (area25DConfig.smooth !== false);
            const showArea = seriesCfg.showArea !== undefined ? seriesCfg.showArea : (area25DConfig.showArea !== false);
            const areaOpacity = seriesCfg.areaOpacity !== undefined ? seriesCfg.areaOpacity : (area25DConfig.areaOpacity !== undefined ? area25DConfig.areaOpacity : 0.5);
            const lineWidth = seriesCfg.lineWidth !== undefined ? seriesCfg.lineWidth : (area25DConfig.lineWidth || 2);
            const showPoint = seriesCfg.showPoint !== undefined ? seriesCfg.showPoint : (area25DConfig.showPoint !== false);
            const pointSize = seriesCfg.pointSize !== undefined ? seriesCfg.pointSize : (area25DConfig.pointSize || 6);
            const pointColor = seriesCfg.pointColor || seriesColor;
            const pointStyle = seriesCfg.pointStyle || area25DConfig.pointStyle || 'circle';
            const points = series.values.map((value, idx) => ({
                x: padding.left + idx * pointWidth,
                y: padding.top + chartHeight - ((value - finalAxisMin) / axisRange) * chartHeight
            }));
            points.forEach((point, dataIndex) => { if (Number.isFinite(point.y)) pickPoints.push({ ...point, dataIndex, seriesIndex: seriesData.indexOf(series) }); });
            for (const segment of finiteSegments(points)) {
                if (showArea) draw25DArea(ctx, segment, baseY, seriesColor, areaOpacity, depth, angle, smooth);
                drawLine(ctx, segment, seriesColor, lineWidth, smooth);
                if (showPoint) drawPoints(ctx, segment, pointColor, pointSize, pointStyle);
            }
        }
        if (hoveredCategoryIndex.value >= 0 && hoveredCategoryIndex.value < categoryCount) {
            drawHoverHighlight(ctx, hoveredCategoryIndex.value, padding, chartHeight, pointWidth);
            visibleSeries.forEach(series => {
                const seriesCfg = series.config || {};
                const pointSize = seriesCfg.pointSize !== undefined ? seriesCfg.pointSize : (area25DConfig.pointSize || 6);
                const pointColor = seriesCfg.pointColor || series.color;
                const pointStyle = seriesCfg.pointStyle || area25DConfig.pointStyle || 'circle';
                const value = series.values[hoveredCategoryIndex.value];
                if (!Number.isFinite(value)) return;
                const point = {
                    x: padding.left + hoveredCategoryIndex.value * pointWidth,
                    y: padding.top + chartHeight - ((value - finalAxisMin) / axisRange) * chartHeight
                };
                drawPoints(ctx, [point], pointColor, pointSize + 2, pointStyle);
            });
        }
    };
    const handleMouseMove = (event: MouseEvent) => {
        if (!area25DRef.value)
            return;
        const tooltipConfig = tooltipConfigComputed.value;
        const container = area25DRef.value;
        const rect = container.getBoundingClientRect();
        const x = (event.clientX - rect.left) * container.clientWidth / rect.width;
        const y = (event.clientY - rect.top) * container.clientHeight / rect.height;
        const { padding, chartWidth, chartHeight, categoryCount } = chartAreaInfo;
        if (x >= padding.left && x <= padding.left + chartWidth &&
            y >= padding.top && y <= padding.top + chartHeight &&
            categoryCount > 0) {
            const catIndex = categoryAt(x);
            if (catIndex >= 0 && catIndex < categoryCount) {
                if (hoveredCategoryIndex.value !== catIndex) {
                    hoveredCategoryIndex.value = catIndex;
                    bindChart();
                }
                if (tooltipConfig.show) {
                    const { categories, seriesData } = currentChartData;
                    const category = categories[catIndex];
                    const items: TooltipItem[] = seriesData
                        .filter(s => legendVisible.value.has(s.name))
                        .map(s => ({
                        name: s.name,
                        value: s.values[catIndex],
                        color: getPrimaryColor(s.color),
                        suffix: String(tooltipConfig.valueSuffix ?? '')
                    }));
                    tooltipData.value = { category, items };
                    const tooltipEl = tooltipRef.value;
                    const tooltipWidth = tooltipEl?.offsetWidth || 150;
                    const tooltipHeight = tooltipEl?.offsetHeight || 100;
                    let tipX = x + 15;
                    let tipY = y + 15;
                    if (tipX + tooltipWidth > container.clientWidth - 5) {
                        tipX = x - tooltipWidth - 10;
                    }
                    if (tipY + tooltipHeight > container.clientHeight - 5) {
                        tipY = y - tooltipHeight - 10;
                    }
                    tooltipPosition.value = { x: Math.max(5, tipX), y: Math.max(5, tipY) };
                    tooltipVisible.value = true;
                }
            }
            else {
                if (hoveredCategoryIndex.value !== -1) {
                    hoveredCategoryIndex.value = -1;
                    bindChart();
                }
                tooltipVisible.value = false;
            }
        }
        else {
            if (hoveredCategoryIndex.value !== -1) {
                hoveredCategoryIndex.value = -1;
                bindChart();
            }
            tooltipVisible.value = false;
        }
    };
    const handleMouseLeave = () => {
        tooltipVisible.value = false;
        if (hoveredCategoryIndex.value !== -1) {
            hoveredCategoryIndex.value = -1;
            bindChart();
        }
    };
    const selectLegend = (hitBox: LegendHitBox) => {
        const cfg = unref(chartConfig), legendConfig = cfg?.option?.legend || {};
        if (legendConfig.show === false || legendConfig.selectedMode === false) return;
        if (legendConfig.selectedMode === 'single') legendVisible.value = new Set([hitBox.name]);
        else if (legendVisible.value.has(hitBox.name)) {
            if (legendVisible.value.size > 1) legendVisible.value.delete(hitBox.name);
        } else legendVisible.value.add(hitBox.name);
        bindChart();
    };
    const activateLegend = (key: string) => {
        const index = legendControls.value.findIndex(control => control.key === key && !control.disabled);
        if (index >= 0 && legendHitBoxes[index]) selectLegend(legendHitBoxes[index]);
    };
    const handleLegendClick = (event: MouseEvent) => {
        if (!area25DRef.value)
            return;
        const container = area25DRef.value;
        const containerRect = container.getBoundingClientRect();
        const x = (event.clientX - containerRect.left) * container.clientWidth / containerRect.width;
        const y = (event.clientY - containerRect.top) * container.clientHeight / containerRect.height;
        const hitBox = legendHitBoxes.find(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height);
        if (hitBox) selectLegend(hitBox);
    };
    const hit = (event: MouseEvent) => {
        const host = area25DRef.value; if (!host || !pickPoints.length) return null;
        const rect = host.getBoundingClientRect(), x = (event.clientX - rect.left) * host.clientWidth / rect.width, y = (event.clientY - rect.top) * host.clientHeight / rect.height;
        if (legendHitBoxes.some(box => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height)) return null;
        const { padding, chartWidth, chartHeight } = chartAreaInfo;
        if (x < padding.left || x > padding.left + chartWidth || y < padding.top || y > padding.top + chartHeight) return null;
        const category = categoryAt(x);
        let pick: (typeof pickPoints)[number] | null = null, distance = Infinity;
        for (const point of pickPoints) {
            if (point.dataIndex !== category) continue;
            const dx = point.x - x, dy = point.y - y, next = dx * dx + dy * dy;
            if (next < distance) { distance = next; pick = point; }
        }
        if (!pick) return null;
        const cfg = unref(chartConfig), fields = cfg.option.dataset.dimensions, row = cfg.option.dataset.source[pick.dataIndex], value = numeric(row[fields[pick.seriesIndex + 1]]);
        return { row, name: row[fields[0]], value, dataIndex: pick.dataIndex, seriesIndex: pick.seriesIndex, seriesName: currentChartData.seriesData[pick.seriesIndex].name, dimensionValue: row[fields[0]], measureValue: value, dimensionName: fields[0], measureName: fields[pick.seriesIndex + 1], categoryField: fields[0], valueFields: fields.slice(1), allMeasureValues: Object.fromEntries(fields.slice(1).map((field: string) => [field, Number.isFinite(numeric(row[field])) ? numeric(row[field]) : null])) };
    };
    return { tooltipVisible, tooltipData, tooltipStyle, tooltipConfigComputed, render: bindChart, reset: () => { legendHitBoxes = []; legendControls.value = []; pickPoints = []; }, move: handleMouseMove, leave: handleMouseLeave, click: handleLegendClick, hit, legendControls, activateLegend, geometry: () => pickPoints };
}
