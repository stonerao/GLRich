import { cell as ref, derive as computed } from '../state';
import { depthEasing as easingFunctions } from '../easing';
import type { CanvasLegendControl, EngineContext } from '../types';
import { getPrimaryColor } from '../colors';
import { radialCanvasPaint } from '../radial';
import { linearCanvasGradient } from '../linear';
import { isCssGradientString, parseColorValue } from '@w3d/ui/paint-value';
import { conicCanvasPaint, readConicPaint, type ConicPaint } from '../conic';
import { buildNiceTicks, formatTickValue } from '../axisTicks';
import { wrapText } from '../../../../runtime/echarts/text-wrap';
import { finiteSegments, numeric } from '../numeric';
import { readMixedConfig } from '../../mixed/model';
import { mixedLabelPoint } from '../../mixed/series/labels';
import { strokeBarOutline } from '../bar/bindHelpers';
import { drawParticleGlyph } from '../particleGlyph';
export function createEngine(context: EngineContext) {
    const props = { get chartConfig() { return context.component.value; } };
    const mixed25DRef = context.host, canvasRef = context.canvas, tooltipRef = context.tooltip;
    let particles: any[] = [];
    let particleFrameAt: number | null = null;
    let particleKeys = '';
    const visibleSeries = ref<Set<string>>(new Set());
    let knownSeries = new Set<string>();
    let knownLegendSettings = '';
    const legendControls = ref<CanvasLegendControl[]>([]);
    const legendScrollPageIndex = ref(0);
    const lastLegendHitBoxes = ref<Array<{
        x: number;
        y: number;
        w: number;
        h: number;
        kind: 'item' | 'pagerPrev' | 'pagerNext';
        name?: string;
    }>>([]);
    type LegendHitBox = {
        x: number;
        y: number;
        w: number;
        h: number;
        kind: 'item' | 'pagerPrev' | 'pagerNext';
        name?: string;
    };
    type LegendItemType = 'bar' | 'line';
    type LegendDrawItem = {
        name: string;
        type: LegendItemType;
        color: any;
        iconStyle: string;
        x: number;
        y: number;
        w: number;
        h: number;
        labelLines: string[];
        labelMaxLineWidth: number;
    };
    let legendLayoutCacheKey = '';
    let legendLayoutCache: {
        drawItems: LegendDrawItem[];
        hitBoxes: LegendHitBox[];
    } | null = null;
    let legendScrollCacheKey = '';
    let legendScrollCache: {
        pages: number[][];
        itemWidths: number[];
        itemHeights: number[];
        itemLabelWidths: number[];
        iconStyles: string[];
        xMin: number;
        xMax: number;
        availableWidth: number;
        totalHeight: number;
    } | null = null;
    const carouselIndex = ref(-1);
    let carouselTimer: number | null = null;
    const animationProgress = ref(1);
    let animationStartTime: number | null = null;
    const isAnimating = ref(false);
    const dataZoomStart = ref(0);
    const dataZoomEnd = ref(100);
    const hoverCategoryIndex = ref(-1);
    const tooltipVisible = ref(false);
    const tooltipPosition = ref({ x: 0, y: 0 });
    const tooltipData = ref<{
        category: string;
        items: {
            name: string;
            value: number;
            color: string;
            type: string;
            icon?: string;
            suffix?: string;
        }[];
    }>({
        category: '',
        items: []
    });
    const initVisibleSeries = () => {
        const dataset = props.chartConfig.option?.dataset || { dimensions: [] };
        const dimensions = dataset.dimensions || [];
        const series = effectiveSeries(props.chartConfig.option?.series || [], dimensions);
        const legend = props.chartConfig.option?.legend || {}, selected = legend.selected || {};
        const settings = JSON.stringify([legend.selectedMode, selected]);
        const keys = new Set<string>();
        for (let i = 0; i < series.length; i++) {
            const s = series[i] || {};
            if (!hasSeriesField(s, i, dimensions)) continue;
            keys.add(getSeriesFieldKey(s, i, dimensions));
        }
        if (!keys.size) return;
        const settingsChanged = settings !== knownLegendSettings;
        if (settingsChanged) visibleSeries.value.clear();
        else for (const key of visibleSeries.value) if (!keys.has(key)) visibleSeries.value.delete(key);
        for (const key of keys) {
            if ((settingsChanged || !knownSeries.has(key)) && selected[key] !== false && (legend.selectedMode !== 'single' || visibleSeries.value.size === 0)) visibleSeries.value.add(key);
        }
        if (!visibleSeries.value.size) {
            const first = [...keys].find(key => selected[key] !== false);
            if (first) visibleSeries.value.add(first);
        }
        knownSeries = keys;
        knownLegendSettings = settings;
    };
    const clampColorValue = (value: number, min = 0, max = 255) => Math.max(min, Math.min(max, Math.round(value)));
    const parseColorString = (color: string) => {
        if (color.startsWith('#')) {
            let hex = color.slice(1).trim();
            if (hex.length === 3 || hex.length === 4) {
                hex = hex.split('').map(c => c + c).join('');
            }
            if (hex.length === 6 || hex.length === 8) {
                const r = parseInt(hex.slice(0, 2), 16);
                const g = parseInt(hex.slice(2, 4), 16);
                const b = parseInt(hex.slice(4, 6), 16);
                const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
                return { r, g, b, a: Number.isFinite(a) ? a : 1 };
            }
            return { r: 255, g: 255, b: 255, a: 1 };
        }
        if (color.startsWith('rgba')) {
            const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
            if (match) {
                return {
                    r: parseInt(match[1]),
                    g: parseInt(match[2]),
                    b: parseInt(match[3]),
                    a: match[4] !== undefined ? parseFloat(match[4]) : 1
                };
            }
        }
        if (color.startsWith('rgb')) {
            const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
            if (match) {
                return {
                    r: parseInt(match[1]),
                    g: parseInt(match[2]),
                    b: parseInt(match[3]),
                    a: 1
                };
            }
        }
        return null;
    };
    const toRgbaString = ({ r, g, b, a }: {
        r: number;
        g: number;
        b: number;
        a: number;
    }) => `rgba(${r}, ${g}, ${b}, ${a})`;
    const adjustColor = (color: string, factor: number) => {
        const parsed = parseColorString(color);
        if (!parsed) return color;
        const { r, g, b, a } = parsed;
        return toRgbaString({
            r: clampColorValue(r * factor),
            g: clampColorValue(g * factor),
            b: clampColorValue(b * factor),
            a
        });
    };
    interface ColorStop {
        offset: number;
        color: string;
    }
    const getColorStops = (color: any): ColorStop[] => {
        if (typeof color === 'string') {
            return [{ offset: 0, color }, { offset: 1, color }];
        }
        if (color && color.colorStops && Array.isArray(color.colorStops)) {
            return color.colorStops.map((stop: any) => ({
                offset: stop.offset ?? 0,
                color: stop.color ?? '#ffffff'
            }));
        }
        return [{ offset: 0, color: '#00d4ff' }, { offset: 1, color: '#0078ff' }];
    };
    const readCanvasPaint = (value: unknown) => {
        if (value && typeof value === 'object' && (value as ConicPaint).type === 'conic') return value as ConicPaint;
        const color = parseColorValue(value);
        if (typeof color === 'string' && isCssGradientString(color)) {
            const conic = readConicPaint(color);
            if (!conic) throw Error('组合图暂不支持该 CSS 渐变，请在色板中重新设置');
            return conic;
        }
        return color;
    };
    const createPaint = (ctx: CanvasRenderingContext2D, value: unknown, coords: {
        x0: number;
        y0: number;
        x1: number;
        y1: number;
    }, factor = 1): string | CanvasGradient | CanvasPattern => {
        const color = readCanvasPaint(value);
        if (typeof color === 'string') return factor === 1 ? color : adjustColor(color, factor);
        if (!color || !Array.isArray(color.colorStops) || !color.colorStops.length) return '#1890ff';
        const width = coords.x1 - coords.x0, height = coords.y1 - coords.y0;
        if (color.type === 'conic') {
            return conicCanvasPaint(ctx, color, { x: coords.x0, y: coords.y0, width, height }, value => factor === 1 ? value : adjustColor(value, factor));
        }
        if (color.type === 'radial') {
            return radialCanvasPaint(ctx, color, { x: coords.x0, y: coords.y0, width, height },
                value => factor === 1 ? value : adjustColor(value, factor),
                adjustColor(color.colorStops[color.colorStops.length - 1].color, factor));
        }
        return linearCanvasGradient(ctx, color, { x: coords.x0, y: coords.y0, width, height },
            value => factor === 1 ? value : adjustColor(value, factor));
    };
    const parseSpeedValue = (speed: any, defaultValue = 1) => {
        const parsed = typeof speed === 'number' ? speed : parseFloat(String(speed));
        return isNaN(parsed) ? defaultValue : Math.max(0, parsed);
    };
    interface BarArea {
        x: number;
        y: number;
        width: number;
        height: number;
        seriesIndex: number;
        dataIndex: number;
        value?: number;
    }
    let barAreas: BarArea[] = [];
    class Particle {
        x: number = 0;
        y: number = 0;
        size: number = 2;
        speedY: number = -1;
        opacity: number = 1;
        color: string = 'rgba(255, 255, 255, 0.8)';
        barIndex: number = 0;
        relativeX: number = 0;
        relativeY: number = 0;
        speedFactor: number = Math.random();
        maxOpacity: number = 0.5 + Math.random() * 0.5;
        style: string = 'circle';
        constructor(config: any, barIndex: number) {
            this.barIndex = barIndex;
            this.relativeX = Math.random();
            this.relativeY = Math.random();
            this.size = config?.size ?? 2;
            this.speedY = parseSpeedValue(config?.speed, 1) * 0.02;
            this.color = config?.color ?? 'rgba(255, 255, 255, 0.8)';
            this.opacity = 0.5 + Math.random() * 0.5;
        }
        update(config: any, elapsed: number) {
            const min = Math.min(config.minSpeed, config.maxSpeed), max = Math.max(config.minSpeed, config.maxSpeed);
            this.speedY = parseSpeedValue(config.speed, 1) * (min + (max - min) * this.speedFactor) * 0.02;
            this.relativeY += this.speedY * elapsed * 60 / 1000;
            if (this.relativeY >= 1) {
                this.relativeY %= 1;
                this.relativeX = Math.random();
            }
            this.opacity = Math.max(0, 1 - this.relativeY) * this.maxOpacity;
            this.size = config.size; this.color = config.color; this.style = config.style;
        }
        updatePosition() {
            const bar = barAreas[this.barIndex];
            if (!bar || bar.height <= 0)
                return;
            this.x = bar.x + this.relativeX * bar.width;
            this.y = bar.y + (bar.value !== undefined && bar.value < 0 ? this.relativeY : 1 - this.relativeY) * bar.height;
        }
        draw(ctx: CanvasRenderingContext2D, scale: number = 1) {
            const bar = barAreas[this.barIndex];
            if (!bar)
                return;
            ctx.save();
            ctx.beginPath();
            ctx.rect(bar.x, bar.y, bar.width, bar.height); ctx.clip();
            drawParticleGlyph(ctx, { ...this, size: this.size * scale });
            ctx.restore();
        }
    }
    const option = computed(() => props.chartConfig.option);
    const mixed25DConfig = computed(() => readMixedConfig(option.value.mixed25D) as Record<string, any>);
    const getFieldAliasMap = () => {
        return option.value?._fieldAliasMap || props.chartConfig?.request?.dataModelConfig?.fieldAliasMap || {};
    };
    const getFieldDisplayName = (field: string) => {
        const aliasMap = getFieldAliasMap();
        return aliasMap?.[field] || field;
    };
    const getSeriesField = (s: any, idx: number, dimensions: any[]): string => {
        const y = s?.encode?.y;
        const fromEncode = Array.isArray(y) ? y[0] : y;
        const rawKey = typeof fromEncode === 'number' ? dimensions[fromEncode] : fromEncode;
        return String(rawKey || dimensions?.[idx + 1] || s?.name || `series-${idx}`);
    };
    const getSeriesFieldKey = (s: any, idx: number, dimensions: any[]): string => getFieldDisplayName(getSeriesField(s, idx, dimensions));
    const hasSeriesField = (series: any, index: number, dimensions: any[]) => {
        const y = series?.encode?.y, value = Array.isArray(y) ? y[0] : y;
        return typeof value === 'string' && Boolean(value) || typeof value === 'number' && Boolean(dimensions[value]) || index + 1 < dimensions.length;
    };
    const effectiveSeries = (series: any[], dimensions: any[]) => {
        const count = Math.max(0, dimensions.length - 1);
        if (count <= series.length) return series;
        const result = [...series];
        for (let i = series.length; i < count; i++) result.push({
            type: 'bar', name: dimensions[i + 1] || `系列${i + 1}`, yAxisIndex: 0,
            seriesStyle: {
                barWidth: 20, barDepth: 15, borderType: 'solid', borderWidth: 0, borderColor: '#333333',
                showLabel: false, labelColor: '#ffffff', labelFontSize: 12, labelFontWeight: 'normal', labelPosition: 'top',
                showThreshold: false, thresholdValue: 0, thresholdColor: '#ff4d4f', showParticle: false,
                particleStyle: 'circle', particleColor: '#ffff00', particleMinSpeed: 0.5, particleMaxSpeed: 2
            }
        });
        return result;
    };
    const toolsConfig = computed(() => mixed25DConfig.value.tools || {});
    const containerStyle = computed(() => {
        const bgColor = toolsConfig.value.backgroundColor;
        return bgColor ? { backgroundColor: bgColor } : {};
    });
    const tooltipConfig = computed(() => mixed25DConfig.value.tooltip || { show: true });
    const tooltipStyle = computed(() => {
        const cfg = tooltipConfig.value;
        return {
            left: tooltipPosition.value.x + 'px',
            top: tooltipPosition.value.y + 'px',
            background: cfg.backgroundColor || 'rgba(0, 0, 0, 0.85)',
            borderWidth: (cfg.borderWidth ?? 1) + 'px',
            borderColor: cfg.borderColor || '#000000',
            borderStyle: 'solid',
            padding: (cfg.padding ?? 5) + 'px',
            color: cfg.textColor || '#ffffff',
            fontSize: (cfg.fontSize || 12) + 'px'
        };
    });
    const processedData = computed(() => {
        const dataset = option.value.dataset || { dimensions: [], source: [] };
        const dimensions = dataset.dimensions || [];
        let source = dataset.source || [];
        const series = effectiveSeries(option.value.series || [], dimensions);
        const config = mixed25DConfig.value;
        const topN = config.topN || 'none';
        if (topN !== 'none' && source.length > 0) {
            const limit = topN === 'top5' ? 5 : topN === 'top10' ? 10 : source.length;
            const sortDim = dimensions[1];
            if (sortDim) {
                source = [...source]
                    .sort((a: any, b: any) => {
                    const aValue = numeric(a[sortDim]), bValue = numeric(b[sortDim]);
                    return (Number.isFinite(bValue) ? bValue : -Infinity) - (Number.isFinite(aValue) ? aValue : -Infinity);
                })
                    .slice(0, limit);
            }
        }
        const zoomStart = dataZoomStart.value;
        const zoomEnd = dataZoomEnd.value;
        if (config.tools?.dataZoom && source.length > 0 && (zoomStart > 0 || zoomEnd < 100)) {
            const total = source.length;
            const startIdx = Math.floor((zoomStart / 100) * total);
            const endIdx = Math.ceil((zoomEnd / 100) * total);
            source = source.slice(startIdx, Math.max(startIdx + 1, endIdx));
        }
        const barSeriesFields: string[] = [];
        const lineSeriesFields: string[] = [];
        const barSeriesConfigs: any[] = [];
        const lineSeriesConfigs: any[] = [];
        const barOriginalIndices: number[] = [];
        const lineOriginalIndices: number[] = [];
        const hasRightAxis = series.some((s: any) => s.yAxisIndex === 1);
        const categories = source.map((item: any) => item[dimensions[0]]);
        series.forEach((item: any, index: number) => {
            const key = getSeriesFieldKey(item, index, dimensions);
            if (!hasSeriesField(item, index, dimensions))
                return;
            if (visibleSeries.value.has(key)) {
                if (item.type === 'line') {
                    lineSeriesFields.push(getSeriesField(item, index, dimensions));
                    lineSeriesConfigs.push(item);
                    lineOriginalIndices.push(index);
                }
                else {
                    barSeriesFields.push(getSeriesField(item, index, dimensions));
                    barSeriesConfigs.push(item);
                    barOriginalIndices.push(index);
                }
            }
        });
        const barData = barSeriesFields.map(dimName => {
            return source.map((item: any) => numeric(item[dimName]));
        });
        const lineData = lineSeriesFields.map(dimName => {
            return source.map((item: any) => numeric(item[dimName]));
        });
        return { categories, barData, lineData, barSeriesConfigs, lineSeriesConfigs, barOriginalIndices, lineOriginalIndices, filteredSource: source, hasRightAxis };
    });
    const parseLength = (value: any, total: number, fallback: number) => {
        if (typeof value === 'number')
            return value;
        if (typeof value === 'string') {
            if (value.endsWith('%')) {
                return (parseFloat(value) / 100) * total;
            }
            return parseFloat(value) || fallback;
        }
        return fallback;
    };
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
    const wrapTextByPixelWidth = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
        const s = (text ?? '').toString();
        const widthLimit = Number.isFinite(maxWidth) ? maxWidth : 0;
        if (!s)
            return [''];
        if (widthLimit <= 8)
            return [s];
        const lines: string[] = [];
        let line = '';
        let lastBreakPos = -1;
        const pushLine = (val: string) => {
            const t = val.trimEnd();
            lines.push(t.length ? t : val);
        };
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            const next = line + ch;
            if (ch === ' ' || ch === '-' || ch === '_' || ch === '/')
                lastBreakPos = line.length;
            if (ctx.measureText(next).width <= widthLimit || line.length === 0) {
                line = next;
                continue;
            }
            if (lastBreakPos > 0 && lastBreakPos < line.length) {
                const head = line.slice(0, lastBreakPos + 1);
                const tail = line.slice(lastBreakPos + 1) + ch;
                pushLine(head);
                line = tail;
            }
            else {
                pushLine(line);
                line = ch;
            }
            lastBreakPos = -1;
        }
        if (line)
            pushLine(line);
        return lines.length ? lines : [''];
    };
    const resolveLegendXRange = (rectWidth: number, legendConfig: any, outerPadding: number) => {
        let xMin = outerPadding;
        let xMax = rectWidth - outerPadding;
        const left = legendConfig?.left;
        const right = legendConfig?.right;
        if (left !== undefined && left !== null) {
            if (left === 'left' || left === 'center' || left === 'right') {
                xMin = outerPadding;
            }
            else {
                xMin = parseLength(left, rectWidth, outerPadding);
            }
        }
        if (right !== undefined && right !== null) {
            if (right === 'right') {
                xMax = rectWidth - outerPadding;
            }
            else {
                const r = parseLength(right, rectWidth, outerPadding);
                xMax = rectWidth - r;
            }
        }
        xMin = clamp(xMin, 0, rectWidth);
        xMax = clamp(xMax, 0, rectWidth);
        if (xMax < xMin)
            xMax = xMin;
        return { xMin, xMax, availableWidth: Math.max(0, xMax - xMin) };
    };
    const buildLegendScrollCache = (ctx: CanvasRenderingContext2D, rect: {
        width: number;
        height: number;
    }, legendConfig: any, legendItems: Array<{
        name: string;
        color: any;
        type: LegendItemType;
    }>, defaultIconStyle: string, fontFamily: string, fontSize: number, fontWeight: string, itemWidth: number, itemHeight: number, itemGap: number, iconLabelGap: number) => {
        const outerPadding = 20;
        const orient = legendConfig.orient || 'horizontal';
        const { xMin, xMax, availableWidth } = resolveLegendXRange(rect.width, legendConfig, outerPadding);
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        const lineHeight = Math.max(itemHeight, Math.round(fontSize * 1.25));
        const itemWidths: number[] = [];
        const itemHeights: number[] = [];
        const itemLabelWidths: number[] = [];
        const iconStyles: string[] = [];
        legendItems.forEach((it) => {
            const iconStyle = it.type === 'line' ? 'line' : defaultIconStyle;
            iconStyles.push(iconStyle);
            const labelW = ctx.measureText(it.name).width;
            itemLabelWidths.push(labelW);
            itemWidths.push(itemWidth + iconLabelGap + labelW);
            itemHeights.push(lineHeight);
        });
        const arrowSize = 10;
        const ctrlGap = 6;
        const pageTextW = ctx.measureText('88/88').width;
        const controlsWidth = arrowSize * 2 + ctrlGap * 3 + pageTextW;
        const controlsHeight = arrowSize * 2 + ctrlGap * 3 + fontSize;
        const pages: number[][] = [];
        if (orient === 'horizontal') {
            const itemAreaWidth = Math.max(0, availableWidth - controlsWidth);
            let page: number[] = [];
            let w = 0;
            itemWidths.forEach((iw, idx) => {
                const add = (page.length > 0 ? itemGap : 0) + iw;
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
            const itemAreaHeight = Math.max(0, rect.height - outerPadding * 2 - controlsHeight);
            const perPage = Math.max(1, Math.floor((itemAreaHeight + itemGap) / (lineHeight + itemGap)));
            for (let i = 0; i < legendItems.length; i += perPage) {
                pages.push(Array.from({ length: Math.min(perPage, legendItems.length - i) }, (_, k) => i + k));
            }
        }
        const totalHeight = orient === 'horizontal' ? lineHeight : (pages[0]?.length || 0) * (lineHeight + itemGap) - itemGap + controlsHeight;
        return { pages, itemWidths, itemHeights, itemLabelWidths, iconStyles, xMin, xMax, availableWidth, totalHeight };
    };
    const drawLegendPager = (ctx: CanvasRenderingContext2D, orient: 'horizontal' | 'vertical', x: number, y: number, pageIndex: number, pageCount: number, fontSize: number, textColor: string) => {
        const arrowSize = 10;
        const gap = 6;
        const disabledAlpha = 0.35;
        const pageText = `${pageIndex + 1}/${Math.max(1, pageCount)}`;
        ctx.save();
        ctx.fillStyle = textColor;
        ctx.strokeStyle = textColor;
        ctx.lineWidth = 1;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${fontSize}px Arial`;
        if (orient === 'horizontal') {
            const prevX = x + arrowSize / 2;
            const centerY = y;
            ctx.save();
            ctx.globalAlpha = pageIndex > 0 ? 1 : disabledAlpha;
            ctx.beginPath();
            ctx.moveTo(prevX + 3, centerY - arrowSize / 2);
            ctx.lineTo(prevX + 3, centerY + arrowSize / 2);
            ctx.lineTo(prevX - 3, centerY);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            const textX = x + arrowSize + gap + ctx.measureText(pageText).width / 2;
            ctx.fillText(pageText, textX, centerY);
            const nextX = textX + ctx.measureText(pageText).width / 2 + gap + arrowSize / 2;
            ctx.save();
            ctx.globalAlpha = pageIndex < pageCount - 1 ? 1 : disabledAlpha;
            ctx.beginPath();
            ctx.moveTo(nextX - 3, centerY - arrowSize / 2);
            ctx.lineTo(nextX - 3, centerY + arrowSize / 2);
            ctx.lineTo(nextX + 3, centerY);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            ctx.restore();
            const pageTextW = ctx.measureText(pageText).width;
            const width = arrowSize * 2 + gap * 2 + pageTextW;
            return {
                width,
                prevBox: { x: x, y: y - arrowSize / 2 - 2, w: arrowSize + 4, h: arrowSize + 4 },
                nextBox: { x: x + width - (arrowSize + 4), y: y - arrowSize / 2 - 2, w: arrowSize + 4, h: arrowSize + 4 }
            };
        }
        const centerX = x;
        const prevY = y + arrowSize / 2;
        ctx.save();
        ctx.globalAlpha = pageIndex > 0 ? 1 : disabledAlpha;
        ctx.beginPath();
        ctx.moveTo(centerX - arrowSize / 2, prevY + 3);
        ctx.lineTo(centerX + arrowSize / 2, prevY + 3);
        ctx.lineTo(centerX, prevY - 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        const textY = y + arrowSize + gap + fontSize / 2;
        ctx.fillText(pageText, centerX, textY);
        const nextY = textY + fontSize / 2 + gap + arrowSize / 2;
        ctx.save();
        ctx.globalAlpha = pageIndex < pageCount - 1 ? 1 : disabledAlpha;
        ctx.beginPath();
        ctx.moveTo(centerX - arrowSize / 2, nextY - 3);
        ctx.lineTo(centerX + arrowSize / 2, nextY - 3);
        ctx.lineTo(centerX, nextY + 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.restore();
        const height = arrowSize * 2 + gap * 2 + fontSize;
        return {
            height,
            prevBox: { x: x - arrowSize / 2 - 2, y: y, w: arrowSize + 4, h: arrowSize + 4 },
            nextBox: { x: x - arrowSize / 2 - 2, y: y + height - (arrowSize + 4), w: arrowSize + 4, h: arrowSize + 4 }
        };
    };
    const buildLegendLayout = (ctx: CanvasRenderingContext2D, rect: {
        width: number;
        height: number;
    }, legendConfig: any, legendItems: Array<{
        name: string;
        color: any;
        type: LegendItemType;
    }>, defaultIconStyle: string) => {
        const outerPadding = 20;
        const itemWidth = legendConfig.itemWidth || 12;
        const itemHeight = legendConfig.itemHeight || 12;
        const itemGap = legendConfig.itemGap || 25;
        const orient = legendConfig.orient || 'horizontal';
        const textStyle = legendConfig.textStyle || {};
        const fontSize = textStyle.fontSize || 12;
        const fontFamily = textStyle.fontFamily || 'Arial';
        const fontWeight = textStyle.fontWeight || 'normal';
        const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
        const iconLabelGap = 8;
        const rowGap = 10;
        const hitBoxPadding = 4;
        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
        const { xMin, xMax, availableWidth } = resolveLegendXRange(rect.width, legendConfig, outerPadding);
        const maxLabelWidth = Math.max(0, availableWidth - itemWidth - iconLabelGap);
        const prepared = legendItems.map((it) => {
            const iconStyle = it.type === 'line' ? 'line' : defaultIconStyle;
            const lines = wrapTextByPixelWidth(ctx, it.name, maxLabelWidth);
            const maxLineW = lines.reduce((m, t) => Math.max(m, ctx.measureText(t).width), 0);
            const w = itemWidth + iconLabelGap + maxLineW;
            const h = Math.max(itemHeight, lines.length * lineHeight);
            return { ...it, iconStyle, labelLines: lines, labelMaxLineWidth: maxLineW, w, h };
        });
        const rows: Array<{
            items: typeof prepared;
            width: number;
            height: number;
        }> = [];
        if (orient === 'horizontal') {
            let rowItems: typeof prepared = [];
            let rowWidth = 0;
            let rowHeight = 0;
            prepared.forEach((it) => {
                const addW = (rowItems.length > 0 ? itemGap : 0) + it.w;
                if (rowItems.length > 0 && rowWidth + addW > availableWidth) {
                    rows.push({ items: rowItems, width: rowWidth, height: rowHeight });
                    rowItems = [it];
                    rowWidth = it.w;
                    rowHeight = it.h;
                }
                else {
                    rowItems.push(it);
                    rowWidth += addW;
                    rowHeight = Math.max(rowHeight, it.h);
                }
            });
            if (rowItems.length > 0)
                rows.push({ items: rowItems, width: rowWidth, height: rowHeight });
        }
        else {
            prepared.forEach((it) => rows.push({ items: [it], width: it.w, height: it.h }));
        }
        const totalLegendHeight = rows.reduce((sum, r, idx) => sum + r.height + (idx > 0 ? rowGap : 0), 0);
        let startY = outerPadding;
        const top = legendConfig.top;
        const bottom = legendConfig.bottom;
        if (top !== undefined && top !== null) {
            if (top === 'middle' || top === 'center')
                startY = (rect.height - totalLegendHeight) / 2;
            else if (top === 'bottom')
                startY = rect.height - totalLegendHeight - outerPadding;
            else if (top === 'top')
                startY = outerPadding;
            else
                startY = parseLength(top, rect.height, outerPadding);
        }
        else if (bottom !== undefined && bottom !== null) {
            if (bottom === 'bottom')
                startY = rect.height - totalLegendHeight - outerPadding;
            else {
                const b = parseLength(bottom, rect.height, outerPadding);
                startY = rect.height - totalLegendHeight - b;
            }
        }
        if (!Number.isFinite(startY))
            startY = outerPadding;
        const left = legendConfig.left;
        const right = legendConfig.right;
        const alignMode: 'center' | 'right' | 'left' = left === 'center' || (left === undefined && right === undefined)
            ? 'center'
            : left === 'right' || (left === undefined && right !== undefined)
                ? 'right'
                : 'left';
        const drawItems: LegendDrawItem[] = [];
        const hitBoxes: LegendHitBox[] = [];
        let y = startY;
        rows.forEach((row, rowIndex) => {
            const rowTop = y + (rowIndex > 0 ? rowGap : 0);
            const rowWidth = row.width;
            let x = xMin;
            if (alignMode === 'center')
                x = xMin + (availableWidth - rowWidth) / 2;
            else if (alignMode === 'right')
                x = xMax - rowWidth;
            row.items.forEach((it, idx) => {
                const itemX = x + (idx > 0 ? itemGap : 0);
                const itemW = it.w;
                const itemH = it.h;
                drawItems.push({
                    name: it.name,
                    type: it.type,
                    color: it.color,
                    iconStyle: it.iconStyle,
                    x: itemX,
                    y: rowTop,
                    w: itemW,
                    h: itemH,
                    labelLines: it.labelLines,
                    labelMaxLineWidth: it.labelMaxLineWidth
                });
                hitBoxes.push({
                    x: itemX - hitBoxPadding,
                    y: rowTop - hitBoxPadding,
                    w: itemW + hitBoxPadding * 2,
                    h: itemH + hitBoxPadding * 2,
                    kind: 'item',
                    name: it.name
                });
                x = itemX + itemW;
            });
            y = rowTop + row.height;
        });
        return { drawItems, hitBoxes };
    };
    const render = () => {
        lastLegendHitBoxes.value = [];
        legendControls.value = [];
        const canvas = canvasRef.value;
        const container = mixed25DRef.value;
        if (!canvas || !container)
            return;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const rect = {
            width: container.clientWidth,
            height: container.clientHeight
        };
        if (rect.width <= 0 || rect.height <= 0)
            return;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, rect.width, rect.height);
        const config = mixed25DConfig.value;
        const grid = option.value.grid || {};
        if (config.title?.show && config.title?.text) {
            const titleConfig = config.title;
            ctx.save();
            ctx.fillStyle = titleConfig.color || '#bcd3eb';
            ctx.font = `${titleConfig.fontWeight || 'normal'} ${titleConfig.fontSize || 24}px Arial`;
            let titleX = titleConfig.left ?? 30;
            if (titleConfig.position === 'center') {
                ctx.textAlign = 'center';
                titleX = rect.width / 2;
            }
            else if (titleConfig.position === 'right') {
                ctx.textAlign = 'right';
                titleX = rect.width - (titleConfig.left ?? 30);
            }
            else {
                ctx.textAlign = 'left';
            }
            ctx.textBaseline = 'top';
            ctx.fillText(titleConfig.text, titleX, titleConfig.top ?? 15);
            ctx.restore();
        }
        const padding = {
            left: parseLength(grid.left, rect.width, rect.width * 0.1),
            right: parseLength(grid.right, rect.width, rect.width * 0.1),
            top: parseLength(grid.top, rect.height, 60),
            bottom: parseLength(grid.bottom, rect.height, 60)
        };
        const chartWidth = rect.width - padding.left - padding.right;
        const chartHeight = rect.height - padding.top - padding.bottom;
        const { categories, barData, lineData, barSeriesConfigs, lineSeriesConfigs, barOriginalIndices, lineOriginalIndices, hasRightAxis } = processedData.value || {
            categories: [], barData: [], lineData: [], barSeriesConfigs: [], lineSeriesConfigs: [], barOriginalIndices: [], lineOriginalIndices: [], hasRightAxis: false
        };
        if (!categories.length)
            return;
        const categoryCount = categories.length;
        const barWidthType = config.barWidthType || 'auto';
        const categoryGap = config.categoryGap || 30;
        const barGapStr = config.barGap || '30%';
        const seriesCount = barData.length || 1;
        let barGapValue = 0;
        if (typeof barGapStr === 'string' && barGapStr.endsWith('%')) {
            barGapValue = parseFloat(barGapStr) / 100;
        }
        else {
            barGapValue = parseFloat(barGapStr) || 0;
        }
        let barWidth: number;
        if (barWidthType === 'auto') {
            const availableWidth = chartWidth / categoryCount - categoryGap;
            const effectiveSeriesCount = Math.max(1, seriesCount);
            const gapTotal = effectiveSeriesCount > 1 ? (effectiveSeriesCount - 1) * (typeof barGapValue === 'number' && barGapValue > 1 ? barGapValue : Math.max(0, availableWidth) * barGapValue * 0.3) : 0;
            barWidth = Math.max(10, (Math.max(0, availableWidth) - gapTotal) / effectiveSeriesCount);
        }
        else {
            barWidth = config.barWidth || 20;
        }
        if (!Number.isFinite(barWidth) || barWidth <= 0) {
            barWidth = 20;
        }
        const depth = config.depth || 15;
        const angle = (config.angle || 45) * Math.PI / 180;
        const barStyle = config.barStyle || 'cube';
        const colorsConfig = config.colors || {};
        const textColor = colorsConfig.text || '#bcd3eb';
        const lineColor = colorsConfig.line || '#666666';
        const auxiliaryColors = colorsConfig.auxiliary || ['#1890ff', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d'];
        const barColors = auxiliaryColors.map((color: any) => parseColorValue(color) || '#1890ff');
        const animationType = config.animation || 'linear';
        const easingFn = easingFunctions[animationType] || easingFunctions.linear;
        const animProgress = easingFn(animationProgress.value);
        const dataset = option.value.dataset || { dimensions: [], source: [] };
        const dimensions = dataset.dimensions || [];
        const source = dataset.source || [];
        const series = effectiveSeries(option.value.series || [], dimensions);
        const extents = Array.from({ length: 2 }, () => ({ min: 0, max: 1, dataMin: Infinity, dataMax: -Infinity }));
        series.forEach((s: any, idx: number) => {
            if (!hasSeriesField(s, idx, dimensions)) return;
            const field = getSeriesField(s, idx, dimensions), axis = extents[s.yAxisIndex === 1 ? 1 : 0];
            for (const row of source) {
                const value = numeric(row[field]);
                if (!Number.isFinite(value)) continue;
                axis.min = Math.min(axis.min, value); axis.max = Math.max(axis.max, value);
                axis.dataMin = Math.min(axis.dataMin, value); axis.dataMax = Math.max(axis.dataMax, value);
            }
        });
        const bound = (value: unknown, fallback: number, axis: typeof extents[number]) => {
            const result = value === 'dataMin' ? axis.dataMin : value === 'dataMax' ? axis.dataMax : numeric(value);
            return Number.isFinite(result) ? { value: result, fixed: true } : { value: fallback, fixed: false };
        };
        const yAxis = option.value.yAxis;
        const yAxisLeftConfig = Array.isArray(yAxis) ? yAxis[0] : yAxis;
        const leftMin = bound(yAxisLeftConfig?.min, extents[0].min, extents[0]);
        const leftMax = bound(yAxisLeftConfig?.max, extents[0].max, extents[0]);
        const leftIntervalCfg = yAxisLeftConfig?.interval;
        const leftInterval = (() => {
            const n = typeof leftIntervalCfg === 'number' ? leftIntervalCfg : parseFloat(leftIntervalCfg);
            return Number.isFinite(n) && n > 0 ? n : null;
        })();
        const leftTicksResult = buildNiceTicks({
            min: leftMin.value,
            max: leftMax.value,
            maxTicks: 7,
            preferInteger: true,
            step: leftInterval ?? undefined,
            extend: !(leftMin.fixed || leftMax.fixed)
        });
        let minBarValue = leftTicksResult.min;
        let maxBarValue = leftTicksResult.max;
        const leftTickValues = leftTicksResult.ticks;
        const leftTickPrecision = leftTicksResult.precision;
        const yAxisRightCfg = Array.isArray(yAxis) && yAxis.length > 1 ? yAxis[1] : null;
        const rightMin = bound(yAxisRightCfg?.min, extents[1].min, extents[1]);
        const rightMax = bound(yAxisRightCfg?.max, extents[1].max, extents[1]);
        const rightIntervalCfg = yAxisRightCfg?.interval;
        const rightInterval = (() => {
            const n = typeof rightIntervalCfg === 'number' ? rightIntervalCfg : parseFloat(rightIntervalCfg);
            return Number.isFinite(n) && n > 0 ? n : null;
        })();
        const rightTicksResult = buildNiceTicks({
            min: rightMin.value,
            max: rightMax.value,
            maxTicks: 7,
            preferInteger: true,
            step: rightInterval ?? undefined,
            extend: !(rightMin.fixed || rightMax.fixed)
        });
        let minLineValue = rightTicksResult.min;
        let maxLineValue = rightTicksResult.max;
        const rightTickValues = rightTicksResult.ticks;
        const rightTickPrecision = rightTicksResult.precision;
        const groupWidth = categoryCount > 0 ? chartWidth / categoryCount : chartWidth;
        let actualBarGap = typeof barGapValue === 'number' && barGapValue > 1 ? barGapValue : barWidth * barGapValue;
        if (!Number.isFinite(actualBarGap))
            actualBarGap = 0;
        const effectiveSeriesCount = Math.max(1, seriesCount);
        const totalBarWidth = effectiveSeriesCount * barWidth + (effectiveSeriesCount > 1 ? (effectiveSeriesCount - 1) * actualBarGap : 0);
        let gap = (groupWidth - totalBarWidth) / 2;
        if (!Number.isFinite(gap))
            gap = 0;
        chartAreaInfo = {
            padding,
            chartWidth,
            chartHeight,
            groupWidth,
            categoryCount
        };
        const legendConfig = option.value.legend || {};
        if (legendConfig.show) {
            const dataset = option.value.dataset || { dimensions: [] };
            const dimensions = dataset.dimensions || [];
            const legendItems: {
                name: string;
                color: any;
                type: 'bar' | 'line';
            }[] = [];
            const series = effectiveSeries(option.value.series || [], dimensions);
            series.forEach((s: any, i: number) => {
                if (!hasSeriesField(s, i, dimensions))
                    return;
                const name = getSeriesFieldKey(s, i, dimensions);
                let color: any = auxiliaryColors[i % auxiliaryColors.length];
                if (s.type === 'line') {
                    if (s.itemStyle?.color)
                        color = s.itemStyle.color;
                    else if (s.lineStyle?.color)
                        color = s.lineStyle.color;
                    legendItems.push({ name, color, type: 'line' });
                }
                else {
                    if (s.itemStyle?.color) {
                        color = s.itemStyle.color;
                    }
                    legendItems.push({ name, color, type: 'bar' });
                }
            });
            if (legendItems.length > 0) {
                const textStyle = legendConfig.textStyle || {};
                const fontSize = textStyle.fontSize || 12;
                const fontColor = textStyle.color || '#ffffff';
                const orient = (legendConfig.orient || 'horizontal') as 'horizontal' | 'vertical';
                const legendType = legendConfig.type === 'scroll' ? 'scroll' : 'plain';
                const defaultIconStyle = legendConfig.icon || 'rect';
                const fontFamily = textStyle.fontFamily || 'Arial';
                const fontWeight = textStyle.fontWeight || 'normal';
                const itemWidth = legendConfig.itemWidth || 12;
                const itemHeight = legendConfig.itemHeight || 12;
                const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
                const iconLabelGap = 8;
                if (legendType === 'scroll') {
                    const itemGap = legendConfig.itemGap || 25;
                    ctx.textBaseline = 'middle';
                    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
                    const scrollKey = [
                        rect.width,
                        rect.height,
                        'scroll',
                        orient,
                        legendConfig.left,
                        legendConfig.right,
                        legendConfig.top,
                        legendConfig.bottom,
                        legendConfig.icon,
                        itemWidth,
                        itemHeight,
                        itemGap,
                        fontSize,
                        fontFamily,
                        fontWeight,
                        legendItems.map(i => `${i.name}:${i.type}`).join('|')
                    ].join('||');
                    if (scrollKey !== legendScrollCacheKey) {
                        legendScrollCacheKey = scrollKey;
                        legendScrollCache = buildLegendScrollCache(ctx, rect, legendConfig, legendItems, defaultIconStyle, fontFamily, fontSize, fontWeight, itemWidth, itemHeight, itemGap, iconLabelGap);
                        legendScrollPageIndex.value = 0;
                    }
                    const cache = legendScrollCache;
                    if (!cache || cache.pages.length === 0) {
                        lastLegendHitBoxes.value = [];
                    }
                    else {
                        const pageCount = cache.pages.length;
                        const pageIndex = Math.max(0, Math.min(legendScrollPageIndex.value, pageCount - 1));
                        if (pageIndex !== legendScrollPageIndex.value)
                            legendScrollPageIndex.value = pageIndex;
                        const page = cache.pages[pageIndex] || [];
                        let pageItemsWidth = 0;
                        let pageItemsHeight = 0;
                        const lineH = Math.max(itemHeight, Math.round(fontSize * 1.25));
                        if (orient === 'horizontal') {
                            page.forEach((idx, i) => { pageItemsWidth += cache.itemWidths[idx] + (i > 0 ? itemGap : 0); });
                            pageItemsHeight = lineH;
                        }
                        else {
                            pageItemsWidth = Math.max(...page.map(idx => cache.itemWidths[idx]), 0);
                            pageItemsHeight = page.length * (lineH + itemGap) - (page.length > 0 ? itemGap : 0);
                        }
                        const outerPadding = 20;
                        const ctrlGap = 6;
                        const pageText = `${pageIndex + 1}/${Math.max(1, pageCount)}`;
                        const pageTextW = ctx.measureText(pageText).width;
                        const arrowSize = 10;
                        const controlsWidth = orient === 'horizontal' ? (arrowSize * 2 + ctrlGap * 2 + pageTextW) : (arrowSize + 4);
                        const controlsHeight = orient === 'vertical' ? (arrowSize * 2 + ctrlGap * 2 + fontSize) : (arrowSize + 4);
                        let startX = cache.xMin;
                        let startY = outerPadding;
                        const top = legendConfig.top;
                        const bottom = legendConfig.bottom;
                        const totalLegendHeight = orient === 'horizontal' ? pageItemsHeight : (pageItemsHeight + ctrlGap + controlsHeight);
                        if (top !== undefined && top !== null) {
                            if (top === 'middle' || top === 'center')
                                startY = (rect.height - totalLegendHeight) / 2;
                            else if (top === 'bottom')
                                startY = rect.height - totalLegendHeight - outerPadding;
                            else if (top === 'top')
                                startY = outerPadding;
                            else
                                startY = parseLength(top, rect.height, outerPadding);
                        }
                        else if (bottom !== undefined && bottom !== null) {
                            if (bottom === 'bottom')
                                startY = rect.height - totalLegendHeight - outerPadding;
                            else
                                startY = rect.height - totalLegendHeight - parseLength(bottom, rect.height, outerPadding);
                        }
                        if (!Number.isFinite(startY))
                            startY = outerPadding;
                        const left = legendConfig.left;
                        const right = legendConfig.right;
                        const alignMode: 'center' | 'right' | 'left' = left === 'center' || (left === undefined && right === undefined)
                            ? 'center'
                            : left === 'right' || (left === undefined && right !== undefined)
                                ? 'right'
                                : 'left';
                        const totalLegendWidth = orient === 'horizontal'
                            ? (pageItemsWidth + (pageCount > 1 ? (ctrlGap + controlsWidth) : 0))
                            : Math.max(pageItemsWidth, arrowSize + 4);
                        if (alignMode === 'center')
                            startX = (rect.width - totalLegendWidth) / 2;
                        else if (alignMode === 'right')
                            startX = cache.xMax - totalLegendWidth;
                        else
                            startX = cache.xMin;
                        if (!Number.isFinite(startX))
                            startX = cache.xMin;
                        const hitBoxes: LegendHitBox[] = [];
                        if (orient === 'horizontal') {
                            const centerY = startY + pageItemsHeight / 2;
                            let x = startX;
                            page.forEach((idx) => {
                                const it = legendItems[idx];
                                const iconStyle = cache.iconStyles[idx];
                                const isVisible = visibleSeries.value.has(it.name);
                                const opacity = isVisible ? 1 : 0.4;
                                ctx.save();
                                ctx.globalAlpha = opacity;
                                const itemLeft = x;
                                const iconCenterY = centerY;
                                const itemCenterX = itemLeft + itemWidth / 2;
                                const paint = createPaint(ctx, it.color, { x0: itemLeft, y0: iconCenterY - itemHeight / 2, x1: itemLeft + itemWidth, y1: iconCenterY + itemHeight / 2 });
                                ctx.fillStyle = paint; ctx.strokeStyle = paint;
                                ctx.beginPath();
                                if (iconStyle === 'line') {
                                    ctx.lineWidth = 2;
                                    ctx.lineCap = 'round';
                                    ctx.beginPath();
                                    ctx.moveTo(itemLeft, iconCenterY);
                                    ctx.lineTo(itemLeft + itemWidth, iconCenterY);
                                    ctx.stroke();
                                    ctx.beginPath();
                                    ctx.arc(itemCenterX, iconCenterY, 3, 0, Math.PI * 2);
                                    ctx.fill();
                                }
                                else if (iconStyle === 'circle') {
                                    ctx.arc(itemCenterX, iconCenterY, Math.min(itemWidth, itemHeight) / 2, 0, Math.PI * 2);
                                    ctx.fill();
                                }
                                else if (iconStyle === 'rect') {
                                    ctx.rect(itemLeft, iconCenterY - itemHeight / 2, itemWidth, itemHeight);
                                    ctx.fill();
                                }
                                else {
                                    ctx.rect(itemLeft, iconCenterY - itemHeight / 2, itemWidth, itemHeight);
                                    ctx.fill();
                                }
                                ctx.fillStyle = fontColor || '#fff';
                                if (!isVisible)
                                    ctx.fillStyle = '#666';
                                ctx.textAlign = 'left';
                                ctx.fillText(it.name, itemLeft + itemWidth + iconLabelGap, iconCenterY);
                                ctx.restore();
                                hitBoxes.push({ x: itemLeft - 4, y: centerY - pageItemsHeight / 2 - 4, w: cache.itemWidths[idx] + 8, h: pageItemsHeight + 8, kind: 'item', name: it.name });
                                x += cache.itemWidths[idx] + itemGap;
                            });
                            if (pageCount > 1) {
                                const pagerX = startX + pageItemsWidth + ctrlGap;
                                const pagerY = centerY;
                                const pager = drawLegendPager(ctx, 'horizontal', pagerX, pagerY, pageIndex, pageCount, fontSize, fontColor || '#B9B8CE');
                                hitBoxes.push({ ...pager.prevBox, kind: 'pagerPrev' });
                                hitBoxes.push({ ...pager.nextBox, kind: 'pagerNext' });
                            }
                        }
                        else {
                            let y = startY;
                            const x = startX;
                            page.forEach((idx) => {
                                const it = legendItems[idx];
                                const iconStyle = cache.iconStyles[idx];
                                const isVisible = visibleSeries.value.has(it.name);
                                const opacity = isVisible ? 1 : 0.4;
                                const centerY = y + lineH / 2;
                                const itemLeft = x;
                                const itemCenterX = itemLeft + itemWidth / 2;
                                ctx.save();
                                ctx.globalAlpha = opacity;
                                const paint = createPaint(ctx, it.color, { x0: itemLeft, y0: centerY - itemHeight / 2, x1: itemLeft + itemWidth, y1: centerY + itemHeight / 2 });
                                ctx.fillStyle = paint; ctx.strokeStyle = paint;
                                ctx.beginPath();
                                if (iconStyle === 'line') {
                                    ctx.lineWidth = 2;
                                    ctx.lineCap = 'round';
                                    ctx.beginPath();
                                    ctx.moveTo(itemLeft, centerY);
                                    ctx.lineTo(itemLeft + itemWidth, centerY);
                                    ctx.stroke();
                                    ctx.beginPath();
                                    ctx.arc(itemCenterX, centerY, 3, 0, Math.PI * 2);
                                    ctx.fill();
                                }
                                else {
                                    ctx.rect(itemLeft, centerY - itemHeight / 2, itemWidth, itemHeight);
                                    ctx.fill();
                                }
                                ctx.fillStyle = fontColor || '#fff';
                                if (!isVisible)
                                    ctx.fillStyle = '#666';
                                ctx.textAlign = 'left';
                                ctx.fillText(it.name, itemLeft + itemWidth + iconLabelGap, centerY);
                                ctx.restore();
                                hitBoxes.push({ x: itemLeft - 4, y: y - 4, w: cache.itemWidths[idx] + 8, h: lineH + 8, kind: 'item', name: it.name });
                                y += lineH + itemGap;
                            });
                            if (pageCount > 1) {
                                const pagerCenterX = startX + Math.max(pageItemsWidth, arrowSize + 4) / 2;
                                const pagerTopY = startY + pageItemsHeight + ctrlGap;
                                const pager = drawLegendPager(ctx, 'vertical', pagerCenterX, pagerTopY, pageIndex, pageCount, fontSize, fontColor || '#B9B8CE');
                                hitBoxes.push({ ...pager.prevBox, kind: 'pagerPrev' });
                                hitBoxes.push({ ...pager.nextBox, kind: 'pagerNext' });
                            }
                        }
                        lastLegendHitBoxes.value = hitBoxes;
                    }
                }
                else {
                    const legendKey = [
                        rect.width,
                        rect.height,
                        'plain',
                        orient,
                        legendConfig.left,
                        legendConfig.right,
                        legendConfig.top,
                        legendConfig.bottom,
                        legendConfig.icon,
                        itemWidth,
                        itemHeight,
                        legendConfig.itemGap,
                        fontSize,
                        fontFamily,
                        fontWeight,
                        legendItems.map(i => `${i.name}:${i.type}:${getPrimaryColor(i.color as any, '#1890ff')}`).join('|')
                    ].join('||');
                    if (legendKey !== legendLayoutCacheKey) {
                        legendLayoutCacheKey = legendKey;
                        legendLayoutCache = buildLegendLayout(ctx, rect, legendConfig, legendItems, defaultIconStyle);
                    }
                    const cached = legendLayoutCache;
                    if (cached) {
                        lastLegendHitBoxes.value = cached.hitBoxes.map(b => ({ ...b, kind: 'item', name: b.name }));
                        ctx.textBaseline = 'middle';
                        ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
                        cached.drawItems.forEach((it, index) => {
                            const isVisible = visibleSeries.value.has(it.name);
                            const opacity = isVisible ? 1 : 0.4;
                            ctx.save();
                            ctx.globalAlpha = opacity;
                            const itemTop = it.y;
                            const itemLeft = it.x;
                            const iconCenterY = itemTop + it.h / 2;
                            const itemCenterX = itemLeft + itemWidth / 2;
                            const paint = createPaint(ctx, legendItems[index].color, { x0: itemLeft, y0: iconCenterY - itemHeight / 2, x1: itemLeft + itemWidth, y1: iconCenterY + itemHeight / 2 });
                            ctx.fillStyle = paint; ctx.strokeStyle = paint;
                            ctx.beginPath();
                            if (it.iconStyle === 'line') {
                                ctx.lineWidth = 2;
                                ctx.lineCap = 'round';
                                ctx.beginPath();
                                ctx.moveTo(itemLeft, iconCenterY);
                                ctx.lineTo(itemLeft + itemWidth, iconCenterY);
                                ctx.stroke();
                                ctx.beginPath();
                                ctx.arc(itemCenterX, iconCenterY, 3, 0, Math.PI * 2);
                                ctx.fill();
                            }
                            else if (it.iconStyle === 'circle') {
                                ctx.arc(itemCenterX, iconCenterY, Math.min(itemWidth, itemHeight) / 2, 0, Math.PI * 2);
                                ctx.fill();
                            }
                            else if (it.iconStyle === 'rect') {
                                ctx.rect(itemLeft, iconCenterY - itemHeight / 2, itemWidth, itemHeight);
                                ctx.fill();
                            }
                            else if (it.iconStyle === 'roundRect') {
                                const r = Math.min(itemWidth, itemHeight) / 4;
                                const x = itemLeft, y = iconCenterY - itemHeight / 2, w = itemWidth, h = itemHeight;
                                ctx.moveTo(x + r, y);
                                ctx.lineTo(x + w - r, y);
                                ctx.quadraticCurveTo(x + w, y, x + w, y + r);
                                ctx.lineTo(x + w, y + h - r);
                                ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
                                ctx.lineTo(x + r, y + h);
                                ctx.quadraticCurveTo(x, y + h, x, y + h - r);
                                ctx.lineTo(x, y + r);
                                ctx.quadraticCurveTo(x, y, x + r, y);
                                ctx.fill();
                            }
                            else if (it.iconStyle === 'triangle') {
                                ctx.moveTo(itemCenterX, iconCenterY - itemHeight / 2);
                                ctx.lineTo(itemLeft + itemWidth, iconCenterY + itemHeight / 2);
                                ctx.lineTo(itemLeft, iconCenterY + itemHeight / 2);
                                ctx.closePath();
                                ctx.fill();
                            }
                            else if (it.iconStyle === 'diamond') {
                                ctx.moveTo(itemCenterX, iconCenterY - itemHeight / 2);
                                ctx.lineTo(itemLeft + itemWidth, iconCenterY);
                                ctx.lineTo(itemCenterX, iconCenterY + itemHeight / 2);
                                ctx.lineTo(itemLeft, iconCenterY);
                                ctx.closePath();
                                ctx.fill();
                            }
                            else {
                                ctx.rect(itemLeft, iconCenterY - itemHeight / 2, itemWidth, itemHeight);
                                ctx.fill();
                            }
                            ctx.fillStyle = fontColor || '#fff';
                            if (!isVisible)
                                ctx.fillStyle = '#666';
                            ctx.textAlign = 'left';
                            const textX = itemLeft + itemWidth + iconLabelGap;
                            const textBlockHeight = it.labelLines.length * lineHeight;
                            const textStartY = itemTop + (it.h - textBlockHeight) / 2 + lineHeight / 2;
                            it.labelLines.forEach((t, i) => {
                                ctx.fillText(t, textX, textStartY + i * lineHeight);
                            });
                            ctx.restore();
                        });
                    }
                }
            }
        }
        else {
            lastLegendHitBoxes.value = [];
        }
        const pageCount = legendScrollCache?.pages.length || 1;
        legendControls.value = lastLegendHitBoxes.value.map((box, index) => ({
            key: box.kind === 'item' ? 'item-' + index : box.kind,
            label: box.kind === 'item' ? '图例 ' + box.name : box.kind === 'pagerPrev' ? '上一页图例' : '下一页图例',
            description: box.kind === 'item' ? box.name + (visibleSeries.value.has(box.name || '') ? ' 已显示' : ' 已隐藏') : `第${legendScrollPageIndex.value + 1}页，共${pageCount}页`,
            x: box.x, y: box.y, width: box.w, height: box.h,
            pressed: box.kind === 'item' ? visibleSeries.value.has(box.name || '') : undefined,
            disabled: box.kind === 'item' ? legendConfig.selectedMode === false : box.kind === 'pagerPrev' ? legendScrollPageIndex.value <= 0 : legendScrollPageIndex.value >= pageCount - 1
        }));
        const yAxisConfig = Array.isArray(yAxis) ? yAxis[0] : yAxis;
        const splitLine = yAxisConfig?.splitLine;
        if (splitLine?.show !== false) {
            const lineStyle = splitLine?.lineStyle || {};
            ctx.strokeStyle = lineStyle.color || 'rgba(255, 255, 255, 0.1)';
            ctx.lineWidth = lineStyle.width || 1;
            if (lineStyle.type === 'dashed') {
                ctx.setLineDash([5, 5]);
            }
            const valueRange = maxBarValue - minBarValue || 1;
            leftTickValues.forEach((tickValue: number) => {
                const ratio = valueRange > 0 ? (tickValue - minBarValue) / valueRange : 0;
                const clampedRatio = Math.max(0, Math.min(1, ratio));
                const y = padding.top + chartHeight - clampedRatio * chartHeight;
                ctx.beginPath();
                ctx.moveTo(padding.left, y);
                ctx.lineTo(padding.left + chartWidth, y);
                ctx.stroke();
            });
            ctx.setLineDash([]);
        }
        if (yAxisConfig?.axisLine?.show !== false) {
            const axisLineStyle = yAxisConfig?.axisLine?.lineStyle || {};
            ctx.strokeStyle = axisLineStyle.color || lineColor;
            ctx.lineWidth = axisLineStyle.width || 2;
            ctx.beginPath();
            ctx.moveTo(padding.left, padding.top);
            ctx.lineTo(padding.left, padding.top + chartHeight);
            ctx.stroke();
        }
        if (yAxisConfig?.axisLabel?.show !== false) {
            const labelStyle = yAxisConfig?.axisLabel || {};
            ctx.fillStyle = labelStyle.color || textColor;
            const fontSize = labelStyle.fontSize || 12;
            const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
            ctx.font = `${fontSize}px ${labelStyle.fontFamily || 'Arial'}`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const valueRange = maxBarValue - minBarValue || 1;
            const minLabelGap = fontSize * 1.1;
            let lastDrawnY: number | null = null;
            let lastDrawnGap: number = minLabelGap;
            leftTickValues.slice().reverse().forEach((tickValue: number) => {
                const ratio = valueRange > 0 ? (tickValue - minBarValue) / valueRange : 0;
                const clampedRatio = Math.max(0, Math.min(1, ratio));
                const y = padding.top + chartHeight - clampedRatio * chartHeight;
                const label = formatTickValue(tickValue, leftTickPrecision);
                const x = padding.left - (labelStyle.margin || 10);
                if (!label)
                    return;
                const wrapped = wrapText(label, labelStyle.__textWrap);
                const lines = wrapped.split('\n').filter((t: string) => t !== '');
                const dynamicGap = Math.max(minLabelGap, lineHeight * Math.max(lines.length, 1));
                if (lastDrawnY !== null && Math.abs(y - lastDrawnY) < Math.max(dynamicGap, lastDrawnGap))
                    return;
                if (lines.length <= 1) {
                    ctx.fillText(label, x, y);
                }
                else {
                    const startY = y - ((lines.length - 1) * lineHeight) / 2;
                    lines.forEach((t: string, i: number) => {
                        ctx.fillText(t, x, startY + i * lineHeight);
                    });
                }
                lastDrawnY = y;
                lastDrawnGap = dynamicGap;
            });
        }
        if (yAxisConfig?.name) {
            const nameStyle = yAxisConfig.nameTextStyle || {};
            ctx.save();
            ctx.fillStyle = nameStyle.color || textColor;
            ctx.font = `${nameStyle.fontSize || 12}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(yAxisConfig.name, padding.left, padding.top - 8);
            ctx.restore();
        }
        const yAxisRightConfig = Array.isArray(yAxis) && yAxis.length > 1 ? yAxis[1] : null;
        if (hasRightAxis && yAxisRightConfig?.show !== false && yAxisRightConfig) {
            if (yAxisRightConfig.axisLine?.show !== false) {
                const axisLineStyle = yAxisRightConfig.axisLine?.lineStyle || {};
                ctx.strokeStyle = axisLineStyle.color || lineColor;
                ctx.lineWidth = axisLineStyle.width || 1;
                ctx.beginPath();
                ctx.moveTo(padding.left + chartWidth, padding.top);
                ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
                ctx.stroke();
            }
            if (yAxisRightConfig.axisTick?.show !== false) {
                const tickStyle = yAxisRightConfig.axisTick || {};
                const tickLength = tickStyle.length || 0;
                const tickLineStyle = tickStyle.lineStyle || {};
                if (tickLength > 0) {
                    ctx.strokeStyle = tickLineStyle.color || '#333333';
                    ctx.lineWidth = tickLineStyle.width || 1;
                    const valueRange = maxLineValue - minLineValue || 1;
                    rightTickValues.forEach((tickValue: number) => {
                        const ratio = valueRange > 0 ? (tickValue - minLineValue) / valueRange : 0;
                        const clampedRatio = Math.max(0, Math.min(1, ratio));
                        const y = padding.top + chartHeight - clampedRatio * chartHeight;
                        ctx.beginPath();
                        ctx.moveTo(padding.left + chartWidth, y);
                        ctx.lineTo(padding.left + chartWidth + tickLength, y);
                        ctx.stroke();
                    });
                }
            }
            if (yAxisRightConfig.axisLabel?.show !== false) {
                const labelStyle = yAxisRightConfig.axisLabel || {};
                ctx.fillStyle = labelStyle.color || textColor;
                const fontSize = labelStyle.fontSize || 12;
                const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
                ctx.font = `${fontSize}px ${labelStyle.fontFamily || 'Arial'}`;
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                const valueRange = maxLineValue - minLineValue || 1;
                const minLabelGap = fontSize * 1.1;
                let lastDrawnY: number | null = null;
                let lastDrawnGap: number = minLabelGap;
                rightTickValues.slice().reverse().forEach((tickValue: number) => {
                    const ratio = valueRange > 0 ? (tickValue - minLineValue) / valueRange : 0;
                    const clampedRatio = Math.max(0, Math.min(1, ratio));
                    const y = padding.top + chartHeight - clampedRatio * chartHeight;
                    const label = formatTickValue(tickValue, rightTickPrecision);
                    const x = padding.left + chartWidth + (labelStyle.margin || 10);
                    if (!label)
                        return;
                    const wrapped = wrapText(label, labelStyle.__textWrap);
                    const lines = wrapped.split('\n').filter((t: string) => t !== '');
                    const dynamicGap = Math.max(minLabelGap, lineHeight * Math.max(lines.length, 1));
                    if (lastDrawnY !== null && Math.abs(y - lastDrawnY) < Math.max(dynamicGap, lastDrawnGap))
                        return;
                    if (lines.length <= 1) {
                        ctx.fillText(label, x, y);
                    }
                    else {
                        const startY = y - ((lines.length - 1) * lineHeight) / 2;
                        lines.forEach((t: string, i: number) => {
                            ctx.fillText(t, x, startY + i * lineHeight);
                        });
                    }
                    lastDrawnY = y;
                    lastDrawnGap = dynamicGap;
                });
            }
            if (yAxisRightConfig.name) {
                const nameStyle = yAxisRightConfig.nameTextStyle || {};
                ctx.save();
                ctx.fillStyle = nameStyle.color || textColor;
                ctx.font = `${nameStyle.fontSize || 12}px Arial`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(yAxisRightConfig.name, padding.left + chartWidth, padding.top - 8);
                ctx.restore();
            }
        }
        const xAxis = option.value.xAxis;
        if (xAxis?.axisLine?.show !== false) {
            const axisLineStyle = xAxis?.axisLine?.lineStyle || {};
            ctx.strokeStyle = axisLineStyle.color || lineColor;
            ctx.lineWidth = axisLineStyle.width || 1;
            ctx.beginPath();
            ctx.moveTo(padding.left, padding.top + chartHeight);
            ctx.lineTo(padding.left + chartWidth, padding.top + chartHeight);
            ctx.stroke();
        }
        if (xAxis?.axisTick?.show !== false) {
            const tickStyle = xAxis?.axisTick || {};
            const tickLength = tickStyle.length || 0;
            const tickLineStyle = tickStyle.lineStyle || {};
            if (tickLength > 0) {
                ctx.strokeStyle = tickLineStyle.color || '#333333';
                ctx.lineWidth = tickLineStyle.width || 1;
                categories.forEach((_: string, i: number) => {
                    const x = padding.left + groupWidth * i + groupWidth / 2;
                    const y = padding.top + chartHeight;
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x, y + tickLength);
                    ctx.stroke();
                });
            }
        }
        if (xAxis?.axisLabel?.show !== false) {
            const labelStyle = xAxis?.axisLabel || {};
            const rotate = (labelStyle.rotate || 0) * Math.PI / 180;
            const interval = labelStyle.interval === 'auto' ? 0 : (parseInt(labelStyle.interval) || 0);
            const maxLength = labelStyle.formatter ? parseInt(labelStyle.formatter) : 0;
            ctx.fillStyle = labelStyle.color || textColor;
            const fontSize = labelStyle.fontSize || 12;
            const lineHeight = Math.max(12, Math.round(fontSize * 1.25));
            ctx.font = `${fontSize}px ${labelStyle.fontFamily || 'Arial'}`;
            const wrapCfg = labelStyle.__textWrap;
            categories.forEach((cat: string, i: number) => {
                if (interval > 0 && i % (interval + 1) !== 0)
                    return;
                const x = padding.left + groupWidth * i + groupWidth / 2;
                const y = padding.top + chartHeight + (labelStyle.margin || 25);
                let displayText = cat;
                if (maxLength > 0 && cat.length > maxLength) {
                    displayText = cat.substring(0, maxLength) + '...';
                }
                displayText = wrapText(displayText, wrapCfg);
                const lines = displayText.split('\n').filter((t: string) => t !== '');
                ctx.save();
                ctx.translate(x, y);
                if (rotate !== 0) {
                    ctx.rotate(rotate);
                    ctx.textAlign = rotate > 0 ? 'left' : 'right';
                    ctx.textBaseline = 'top';
                }
                else {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                }
                if (lines.length <= 1) {
                    ctx.fillText(displayText, 0, 0);
                }
                else {
                    lines.forEach((t: string, li: number) => {
                        ctx.fillText(t, 0, li * lineHeight);
                    });
                }
                ctx.restore();
            });
        }
        if (xAxis?.name) {
            const nameStyle = xAxis.nameTextStyle || {};
            ctx.save();
            ctx.fillStyle = nameStyle.color || textColor;
            ctx.font = `${nameStyle.fontSize || 12}px Arial`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const titleX = padding.left + chartWidth + 8;
            const titleY = padding.top + chartHeight;
            ctx.fillText(xAxis.name, titleX, titleY);
            ctx.restore();
        }
        barAreas = [];
        barData.forEach((series: number[], seriesIndex: number) => {
            const seriesConfig = barSeriesConfigs[seriesIndex] || {};
            const originalIndex = barOriginalIndices[seriesIndex] ?? seriesIndex;
            const colorConfig = readCanvasPaint(seriesConfig.itemStyle?.color || barColors[originalIndex % barColors.length]) || '#1890ff';
            const seriesStyle = seriesConfig.seriesStyle || {};
            const seriesBarWidth = (barWidthType === 'fixed' && seriesStyle.barWidth) ? seriesStyle.barWidth : barWidth;
            const seriesDepth = (barWidthType === 'fixed' && seriesStyle.barDepth) ? seriesStyle.barDepth : depth;
            const seriesYAxisIndex = seriesConfig.yAxisIndex ?? 0;
            const useRightAxis = seriesYAxisIndex === 1;
            const currentMinValue = useRightAxis ? minLineValue : minBarValue;
            const currentMaxValue = useRightAxis ? maxLineValue : maxBarValue;
            series.forEach((value: number, catIndex: number) => {
                if (!Number.isFinite(value))
                    return;
                const animatedValue = value * animProgress;
                const valueRange = currentMaxValue - currentMinValue;
                const normalizedValue = valueRange > 0 ? (animatedValue - currentMinValue) / valueRange : 0;
                const zeroRatio = valueRange > 0 ? (0 - currentMinValue) / valueRange : 0;
                const barHeight = Math.abs(normalizedValue - zeroRatio) * chartHeight;
                const x = padding.left + groupWidth * catIndex + gap + seriesIndex * (seriesBarWidth + actualBarGap);
                const y = padding.top + chartHeight * (1 - Math.max(normalizedValue, zeroRatio));
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(barHeight) || !Number.isFinite(seriesBarWidth)) {
                    return;
                }
                barAreas.push({ x, y: y - (barHeight ? 0 : 2), width: seriesBarWidth, height: Math.max(4, barHeight), seriesIndex: originalIndex, dataIndex: catIndex, value });
                const isHovered = hoverCategoryIndex.value === catIndex;
                const brightnessBoost = isHovered ? 1.2 : 1.0;
                const opacityFactor = (hoverCategoryIndex.value >= 0 && !isHovered) ? 0.6 : 1.0;
                ctx.save();
                ctx.globalAlpha = opacityFactor;
                const offsetX = seriesDepth * Math.cos(angle);
                const offsetY = seriesDepth * Math.sin(angle);
                if (barStyle === 'cylinder') {
                    const radiusX = seriesBarWidth / 2;
                    const radiusY = seriesDepth / 2;
                    const stops = getColorStops(colorConfig);
                    const baseColor = stops[0]?.color || '#00d4ff';
                    if (typeof colorConfig === 'string') {
                        const h = Math.max(0, barHeight - radiusY);
                        const yRect = y + radiusY;
                        const segCount = 4;
                        const segW = seriesBarWidth / segCount;
                        const factors = [0.65, 1.05, 1.15, 0.75];
                        for (let s = 0; s < segCount; s++) {
                            const segX = x + segW * s;
                            ctx.fillStyle = adjustColor(baseColor, factors[s] * brightnessBoost);
                            ctx.beginPath();
                            ctx.rect(segX, yRect, segW + 0.5, h);
                            ctx.fill();
                        }
                    }
                    else {
                        ctx.fillStyle = createPaint(ctx, colorConfig, { x0: x, y0: y, x1: x + seriesBarWidth, y1: y + barHeight }, brightnessBoost);
                        ctx.beginPath();
                        ctx.rect(x, y + radiusY, seriesBarWidth, Math.max(0, barHeight - radiusY));
                        ctx.fill();
                    }
                    ctx.fillStyle = adjustColor(baseColor, 1.3 * brightnessBoost);
                    ctx.beginPath();
                    ctx.ellipse(x + radiusX, y + radiusY, radiusX, radiusY, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = adjustColor(baseColor, 1.5 * brightnessBoost);
                    ctx.beginPath();
                    ctx.ellipse(x + radiusX, y + radiusY, radiusX * 0.6, radiusY * 0.6, 0, 0, Math.PI * 2);
                    ctx.globalAlpha = 0.3 * opacityFactor;
                    ctx.fill();
                    ctx.globalAlpha = opacityFactor;
                    ctx.fillStyle = adjustColor(stops[stops.length - 1]?.color || baseColor, 0.5 * brightnessBoost);
                    ctx.beginPath();
                    ctx.ellipse(x + radiusX, y + barHeight, radiusX, radiusY, 0, 0, Math.PI);
                    ctx.fill();
                }
                else {
                    const stops = getColorStops(colorConfig);
                    const baseColor = stops[0]?.color || '#00d4ff';
                    if (typeof colorConfig === 'string') {
                        ctx.fillStyle = adjustColor(baseColor, 1.0 * brightnessBoost);
                    }
                    else {
                        ctx.fillStyle = createPaint(ctx, colorConfig, { x0: x, y0: y, x1: x + seriesBarWidth, y1: y + barHeight }, brightnessBoost);
                    }
                    ctx.beginPath();
                    ctx.rect(x, y, seriesBarWidth, barHeight);
                    ctx.fill();
                    if (typeof colorConfig === 'string') {
                        ctx.fillStyle = adjustColor(baseColor, 1.2 * brightnessBoost);
                    }
                    else {
                        ctx.fillStyle = createPaint(ctx, colorConfig, { x0: x, y0: y - offsetY, x1: x + seriesBarWidth + offsetX, y1: y }, 1.2 * brightnessBoost);
                    }
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + offsetX, y - offsetY);
                    ctx.lineTo(x + seriesBarWidth + offsetX, y - offsetY);
                    ctx.lineTo(x + seriesBarWidth, y);
                    ctx.closePath();
                    ctx.fill();
                    if (typeof colorConfig === 'string') {
                        ctx.fillStyle = adjustColor(baseColor, 0.7 * brightnessBoost);
                    }
                    else {
                        ctx.fillStyle = createPaint(ctx, colorConfig, { x0: x + seriesBarWidth, y0: y - offsetY, x1: x + seriesBarWidth + offsetX, y1: y + barHeight }, 0.7 * brightnessBoost);
                    }
                    ctx.beginPath();
                    ctx.moveTo(x + seriesBarWidth, y);
                    ctx.lineTo(x + seriesBarWidth + offsetX, y - offsetY);
                    ctx.lineTo(x + seriesBarWidth + offsetX, y + barHeight - offsetY);
                    ctx.lineTo(x + seriesBarWidth, y + barHeight);
                    ctx.closePath();
                    ctx.fill();
                }
                // 混合图圆柱的底部半椭圆超出正面，外轮廓包含这段高度。
                strokeBarOutline({ ctx, x, y, width: seriesBarWidth, height: barHeight + (barStyle === 'cylinder' ? seriesDepth / 2 : 0), depth: seriesDepth, angle, barStyle, cylinderDepthRatio: 0.5, color: colorConfig, border: seriesStyle }, false);
                ctx.restore();
                const showSeriesLabel = seriesStyle.showLabel !== undefined ? seriesStyle.showLabel : config.label?.showValue;
                if (showSeriesLabel && animProgress >= 0.95) {
                    const labelColor = seriesStyle.labelColor || config.label?.valueColor || '#00d4ff';
                    const labelFontSize = seriesStyle.labelFontSize || config.label?.valueFontSize || 14;
                    const labelFontWeight = seriesStyle.labelFontWeight || config.label?.valueFontWeight || 'bold';
                    const labelPosition = seriesStyle.labelPosition || 'top';
                    ctx.fillStyle = labelColor;
                    ctx.font = `${labelFontWeight} ${labelFontSize}px Arial`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    const seriesConfig = barSeriesConfigs[seriesIndex] || {};
                    const originalIndex = barOriginalIndices[seriesIndex] ?? seriesIndex;
                    const fieldName = getSeriesField(seriesConfig, originalIndex, dimensions);
                    const currentMetricCfgMap = option.value._metricCfgMap || {};
                    const metricCfg = fieldName ? (currentMetricCfgMap[fieldName] || {}) : {};
                    let formattedValue = value;
                    if (typeof metricCfg.decimals === 'number' && Number.isFinite(value)) {
                        formattedValue = Number(value.toFixed(metricCfg.decimals));
                    }
                    const formatter = config.label?.valueFormatter || '{value}';
                    const label = formatter.replace('{value}', String(formattedValue));
                    const placement = mixedLabelPoint(x, y, seriesBarWidth, barHeight, labelPosition);
                    if (labelPosition === 'top') placement.y = y - (barStyle === 'cylinder' ? 5 : offsetY) - 5;
                    ctx.textAlign = placement.align; ctx.textBaseline = placement.baseline;
                    ctx.fillText(label, placement.x, placement.y);
                }
            });
        });
        if (config.line?.enabled !== false && lineData.length) {
            lineData.forEach((series: number[], seriesIndex: number) => {
                const seriesConfig = lineSeriesConfigs[seriesIndex] || {};
                const originalIndex = lineOriginalIndices[seriesIndex] ?? seriesIndex;
                let lineColor = barColors[originalIndex % barColors.length];
                if (seriesConfig.itemStyle && seriesConfig.itemStyle.color) {
                    lineColor = seriesConfig.itemStyle.color;
                }
                else if (seriesConfig.lineStyle && seriesConfig.lineStyle.color) {
                    lineColor = seriesConfig.lineStyle.color;
                }
                const lineColorVal = createPaint(ctx, lineColor, { x0: padding.left, y0: padding.top, x1: padding.left + chartWidth, y1: padding.top + chartHeight });
                const seriesStyle = seriesConfig.seriesStyle || {};
                const lineWidth = seriesStyle.lineWidth ?? seriesConfig.lineStyle?.width ?? config.line?.lineWidth ?? 3;
                const smooth = seriesConfig.smooth !== undefined ? seriesConfig.smooth : (config.line?.smooth !== false);
                const symbolType = seriesStyle.symbol || 'circle';
                const showSymbol = symbolType !== 'none' && (seriesConfig.showSymbol !== undefined ? seriesConfig.showSymbol : (config.line?.showSymbol !== false));
                const symbolSize = seriesStyle.symbolSize ?? seriesConfig.symbolSize ?? config.line?.symbolSize ?? 8;
                const showArea = seriesStyle.showArea === true;
                const borderType = seriesStyle.borderType || 'solid';
                const seriesYAxisIndex = seriesConfig.yAxisIndex ?? 0;
                const useRightAxis = seriesYAxisIndex === 1;
                const axisMin = useRightAxis ? minLineValue : minBarValue;
                const axisMax = useRightAxis ? maxLineValue : maxBarValue;
                const allPoints: {
                    x: number;
                    y: number;
                }[] = [];
                series.forEach((value: number, catIndex: number) => { const x = padding.left + groupWidth * catIndex + groupWidth / 2; const valueRange = axisMax - axisMin; const y = padding.top + chartHeight - ((value - axisMin) / (valueRange || 1)) * chartHeight; allPoints.push({ x, y }); if (Number.isFinite(y))
                    barAreas.push({ x: x - 6, y: y - 6, width: 12, height: 12, seriesIndex: lineOriginalIndices[seriesIndex], dataIndex: catIndex }); });
                for (const points of finiteSegments(allPoints)) {
                    if (showArea && points.length > 1) {
                        ctx.save();
                        ctx.globalAlpha = 0.3;
                        ctx.fillStyle = lineColorVal;
                        ctx.beginPath();
                        ctx.moveTo(points[0].x, padding.top + chartHeight);
                        points.forEach((p) => ctx.lineTo(p.x, p.y));
                        ctx.lineTo(points[points.length - 1].x, padding.top + chartHeight);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                    }
                    ctx.strokeStyle = lineColorVal;
                    ctx.lineWidth = lineWidth;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    if (borderType === 'dashed') {
                        ctx.setLineDash([8, 4]);
                    }
                    else if (borderType === 'dotted') {
                        ctx.setLineDash([2, 2]);
                    }
                    else {
                        ctx.setLineDash([]);
                    }
                    ctx.beginPath();
                    if (smooth && points.length > 2) {
                        ctx.moveTo(points[0].x, points[0].y);
                        for (let i = 0; i < points.length - 1; i++) {
                            const cp1x = (points[i].x + points[i + 1].x) / 2;
                            const cp1y = points[i].y;
                            const cp2x = cp1x;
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
                    ctx.setLineDash([]);
                    if (showSymbol && symbolSize > 0) {
                        points.forEach((p, catIndex) => {
                            const isHovered = hoverCategoryIndex.value === catIndex;
                            const size = isHovered ? symbolSize * 1.5 : symbolSize;
                            const halfSize = size / 2;
                            ctx.save();
                            const isEmptySymbol = symbolType.startsWith('empty');
                            const actualSymbol = isEmptySymbol ? symbolType.replace('empty', '').toLowerCase() : symbolType;
                            ctx.fillStyle = isEmptySymbol ? '#fff' : lineColorVal;
                            ctx.strokeStyle = lineColorVal;
                            ctx.lineWidth = isHovered ? 3 : 2;
                            ctx.beginPath();
                            switch (actualSymbol) {
                                case 'rect':
                                    ctx.rect(p.x - halfSize, p.y - halfSize, size, size);
                                    break;
                                case 'triangle':
                                    ctx.moveTo(p.x, p.y - halfSize);
                                    ctx.lineTo(p.x + halfSize, p.y + halfSize);
                                    ctx.lineTo(p.x - halfSize, p.y + halfSize);
                                    ctx.closePath();
                                    break;
                                case 'diamond':
                                    ctx.moveTo(p.x, p.y - halfSize);
                                    ctx.lineTo(p.x + halfSize, p.y);
                                    ctx.lineTo(p.x, p.y + halfSize);
                                    ctx.lineTo(p.x - halfSize, p.y);
                                    ctx.closePath();
                                    break;
                                case 'pin':
                                    ctx.arc(p.x, p.y - halfSize, halfSize * 0.7, 0, Math.PI * 2);
                                    ctx.moveTo(p.x, p.y - halfSize + halfSize * 0.7);
                                    ctx.lineTo(p.x, p.y + halfSize);
                                    break;
                                case 'arrow':
                                    ctx.moveTo(p.x, p.y - halfSize);
                                    ctx.lineTo(p.x + halfSize, p.y + halfSize * 0.5);
                                    ctx.lineTo(p.x, p.y);
                                    ctx.lineTo(p.x - halfSize, p.y + halfSize * 0.5);
                                    ctx.closePath();
                                    break;
                                case 'circle':
                                default:
                                    ctx.arc(p.x, p.y, halfSize, 0, Math.PI * 2);
                                    break;
                            }
                            if (isEmptySymbol) {
                                ctx.fill();
                                ctx.stroke();
                            }
                            else {
                                ctx.fill();
                                ctx.strokeStyle = '#fff';
                                ctx.stroke();
                            }
                            if (isHovered) {
                                ctx.beginPath();
                                ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
                                ctx.strokeStyle = lineColorVal;
                                ctx.globalAlpha = 0.3;
                                ctx.lineWidth = 4;
                                ctx.stroke();
                            }
                            ctx.restore();
                        });
                    }
                    const showSeriesLabel = seriesStyle.showLabel === true;
                    if (showSeriesLabel && animProgress >= 0.95) {
                        const labelColor = seriesStyle.labelColor || '#ffffff';
                        const labelFontSize = seriesStyle.labelFontSize || 12;
                        const labelFontWeight = seriesStyle.labelFontWeight || 'normal';
                        const labelPosition = seriesStyle.labelPosition || 'top';
                        ctx.fillStyle = labelColor;
                        ctx.font = `${labelFontWeight} ${labelFontSize}px Arial`;
                        ctx.textAlign = 'center';
                        points.forEach((p, catIndex) => {
                            const value = series[catIndex];
                            const placement = mixedLabelPoint(p.x, p.y, 0, 0, labelPosition);
                            ctx.textAlign = placement.align; ctx.textBaseline = placement.baseline;
                            ctx.fillText(String(value), placement.x, placement.y);
                        });
                    }
                }
            });
        }
        const seriesArr = effectiveSeries(option.value.series || [], dimensions);
        seriesArr.forEach((series: any, index: number) => {
            const style = series.seriesStyle || {}, threshold = numeric(style.thresholdValue);
            if (!style.showThreshold || !Number.isFinite(threshold) || !visibleSeries.value.has(getSeriesFieldKey(series, index, dimensions))) return;
            const min = series.yAxisIndex === 1 ? minLineValue : minBarValue, max = series.yAxisIndex === 1 ? maxLineValue : maxBarValue;
            if (threshold < min || threshold > max) return;
            const y = padding.top + chartHeight * (1 - (threshold - min) / (max - min || 1));
            ctx.save(); ctx.strokeStyle = style.thresholdColor || '#ff4d4f'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(padding.left, y); ctx.lineTo(padding.left + chartWidth, y); ctx.stroke(); ctx.restore();
        });
        const validBarIndices = barAreas
            .map((bar, idx) => ({ bar, idx }))
            .filter(item => {
            if (item.bar.height <= 5)
                return false;
            const seriesConfig = seriesArr[item.bar.seriesIndex];
            return seriesConfig?.type !== 'line' && (config.particle?.enabled === true || seriesConfig?.seriesStyle?.showParticle === true);
        })
            .map(item => item.idx);
        if (validBarIndices.length > 0) {
            const globalParticleConfig = config.particle || {};
            const minParticlesPerBar = 3;
            const configuredCount = Math.max(0, Math.trunc(globalParticleConfig.count ?? 30));
            const particlesPerBar = configuredCount === 0 ? 0 : Math.max(minParticlesPerBar, Math.ceil(configuredCount / validBarIndices.length));
            const keys = validBarIndices.join(',') + ':' + particlesPerBar;
            if (particleKeys !== keys) {
                particles = [];
                particleFrameAt = null;
                particleKeys = keys;
                validBarIndices.forEach(barIdx => {
                    const bar = barAreas[barIdx];
                    const seriesConfig = seriesArr[bar.seriesIndex];
                    const seriesStyle = seriesConfig?.seriesStyle || {};
                    const particleConfig = {
                        size: seriesStyle.particleSize ?? globalParticleConfig.size ?? 3,
                        speed: globalParticleConfig.speed ?? 1,
                        minSpeed: seriesStyle.particleMinSpeed ?? 1, maxSpeed: seriesStyle.particleMaxSpeed ?? 1,
                        style: seriesStyle.particleStyle || 'circle',
                        color: seriesStyle.particleColor || globalParticleConfig.color || 'rgba(255, 255, 0, 0.9)'
                    };
                    for (let i = 0; i < particlesPerBar; i++) {
                        particles.push(new Particle(particleConfig, barIdx));
                    }
                });
            }
            const now = context.clock.now(), elapsed = particleFrameAt === null ? 0 : now - particleFrameAt;
            particleFrameAt = now;
            particles.forEach(p => {
                const bar = barAreas[p.barIndex];
                if (bar) {
                    const seriesConfig = seriesArr[bar.seriesIndex];
                    const seriesStyle = seriesConfig?.seriesStyle || {};
                    const particleConfig = {
                        size: seriesStyle.particleSize ?? globalParticleConfig.size ?? 3,
                        speed: globalParticleConfig.speed ?? 1,
                        minSpeed: seriesStyle.particleMinSpeed ?? 1, maxSpeed: seriesStyle.particleMaxSpeed ?? 1,
                        style: seriesStyle.particleStyle || 'circle',
                        color: seriesStyle.particleColor || globalParticleConfig.color || 'rgba(255, 255, 0, 0.9)'
                    };
                    p.update(particleConfig, elapsed);
                    p.updatePosition();
                    p.draw(ctx);
                }
            });
        }
        else {
            particles = [];
            particleFrameAt = null;
            particleKeys = '';
        }
        if (config.carousel?.enabled && carouselIndex.value >= 0 && carouselIndex.value < categoryCount) {
            const carouselConfig = config.carousel;
            const highlightCatIndex = carouselIndex.value;
            const highlightX = padding.left + groupWidth * highlightCatIndex;
            const highlightY = padding.top;
            const highlightW = groupWidth;
            const highlightH = chartHeight;
            ctx.save();
            ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
            if (highlightCatIndex > 0) {
                ctx.fillRect(padding.left, padding.top, groupWidth * highlightCatIndex, chartHeight);
            }
            if (highlightCatIndex < categoryCount - 1) {
                const rightX = padding.left + groupWidth * (highlightCatIndex + 1);
                ctx.fillRect(rightX, padding.top, chartWidth - groupWidth * (highlightCatIndex + 1), chartHeight);
            }
            ctx.restore();
            ctx.save();
            let highlightColor = carouselConfig.highlightColor || 'auto';
            if (highlightColor === 'auto') {
                const firstBarColor = barColors[0];
                highlightColor = typeof firstBarColor === 'string'
                    ? firstBarColor
                    : (firstBarColor?.colorStops?.[0]?.color || '#00d4ff');
            }
            ctx.strokeStyle = highlightColor;
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(highlightX + 2, highlightY, highlightW - 4, highlightH);
            ctx.restore();
            const labelColor = carouselConfig.labelColor || '#36383c';
            const labelFontSize = carouselConfig.labelFontSize || 12;
            const categoryName = categories[highlightCatIndex] || '';
            ctx.save();
            ctx.fillStyle = labelColor;
            ctx.font = `bold ${labelFontSize}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const labelText = categoryName;
            const labelWidth = ctx.measureText(labelText).width + 16;
            const labelHeight = labelFontSize + 8;
            const labelX = highlightX + highlightW / 2;
            const labelY = padding.top + chartHeight + 5;
            ctx.fillStyle = highlightColor;
            ctx.beginPath();
            const radius = 4;
            ctx.moveTo(labelX - labelWidth / 2 + radius, labelY);
            ctx.lineTo(labelX + labelWidth / 2 - radius, labelY);
            ctx.quadraticCurveTo(labelX + labelWidth / 2, labelY, labelX + labelWidth / 2, labelY + radius);
            ctx.lineTo(labelX + labelWidth / 2, labelY + labelHeight - radius);
            ctx.quadraticCurveTo(labelX + labelWidth / 2, labelY + labelHeight, labelX + labelWidth / 2 - radius, labelY + labelHeight);
            ctx.lineTo(labelX - labelWidth / 2 + radius, labelY + labelHeight);
            ctx.quadraticCurveTo(labelX - labelWidth / 2, labelY + labelHeight, labelX - labelWidth / 2, labelY + labelHeight - radius);
            ctx.lineTo(labelX - labelWidth / 2, labelY + radius);
            ctx.quadraticCurveTo(labelX - labelWidth / 2, labelY, labelX - labelWidth / 2 + radius, labelY);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = labelColor;
            ctx.fillText(labelText, labelX, labelY + 4);
            ctx.restore();
        }
    };
    const startEntryAnimation = () => {
        const config = mixed25DConfig.value;
        const animationType = config.animation || 'linear';
        if (animationType === 'none') {
            animationProgress.value = 1;
            isAnimating.value = false;
            render();
            return;
        }
        const duration = (config.animationDuration || 10) * 100;
        animationProgress.value = 0;
        isAnimating.value = true;
        animationStartTime = context.clock.now();
        const animateEntry = (currentTime: number) => {
            if (animationStartTime === null)
                return;
            const elapsed = currentTime - animationStartTime;
            const progress = Math.min(elapsed / duration, 1);
            animationProgress.value = progress;
            render();
            if (progress < 1) {
                context.clock.request(animateEntry);
            }
            else {
                animationProgress.value = 1;
                isAnimating.value = false;
                animationStartTime = null;
            }
        };
        context.clock.request(animateEntry);
    };
    const selectLegend = (hit: LegendHitBox) => {
        if (hit.kind === 'pagerPrev' || hit.kind === 'pagerNext') {
            const cache = legendScrollCache;
            const pageCount = cache?.pages?.length || 0;
            if (pageCount <= 1)
                return;
            if (hit.kind === 'pagerPrev')
                legendScrollPageIndex.value = Math.max(0, legendScrollPageIndex.value - 1);
            else
                legendScrollPageIndex.value = Math.min(pageCount - 1, legendScrollPageIndex.value + 1);
            render();
            return;
        }
        if (hit.kind === 'item' && hit.name) {
            const legendConfig = option.value.legend || {};
            const mode = legendConfig.selectedMode !== undefined ? legendConfig.selectedMode : true;
            if (mode === false)
                return;
            const currentlyVisibleCount = visibleSeries.value.size;
            if (mode === 'single') {
                visibleSeries.value.clear();
                visibleSeries.value.add(hit.name);
            }
            else {
                if (visibleSeries.value.has(hit.name)) {
                    if (currentlyVisibleCount > 1)
                        visibleSeries.value.delete(hit.name);
                }
                else {
                    visibleSeries.value.add(hit.name);
                }
            }
            render();
        }
    };
    const activateLegend = (key: string) => {
        const index = legendControls.value.findIndex(control => control.key === key && !control.disabled);
        if (index >= 0 && lastLegendHitBoxes.value[index]) selectLegend(lastLegendHitBoxes.value[index]);
    };
    const handleCanvasClick = (event: MouseEvent) => {
        if (!mixed25DRef.value) return;
        const container = mixed25DRef.value, rect = container.getBoundingClientRect();
        const x = (event.clientX - rect.left) * container.clientWidth / rect.width, y = (event.clientY - rect.top) * container.clientHeight / rect.height;
        const hit = lastLegendHitBoxes.value.find(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h);
        if (hit) selectLegend(hit);
        else if (tooltipConfig.value.trigger === 'click') updatePointerTooltip(event);
    };
    let chartAreaInfo = {
        padding: { left: 0, top: 0, right: 0, bottom: 0 },
        chartWidth: 0,
        chartHeight: 0,
        groupWidth: 0,
        categoryCount: 0
    };
    const updatePointerTooltip = (event: MouseEvent) => {
        if (!mixed25DRef.value)
            return;
        const container = mixed25DRef.value;
        const rect = container.getBoundingClientRect();
        const scaleX = container.clientWidth / rect.width;
        const scaleY = container.clientHeight / rect.height;
        const x = (event.clientX - rect.left) * scaleX;
        const y = (event.clientY - rect.top) * scaleY;
        if (lastLegendHitBoxes.value.some(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) { tooltipVisible.value = false; return; }
        const { padding, chartWidth, chartHeight, groupWidth, categoryCount } = chartAreaInfo;
        if (x >= padding.left &&
            x <= padding.left + chartWidth &&
            y >= padding.top &&
            y <= padding.top + chartHeight &&
            categoryCount > 0) {
            const relativeX = x - padding.left;
            const catIndex = Math.floor(relativeX / groupWidth);
            const selected = tooltipConfig.value.type === 'single' ? hit(event) : undefined;
            if (tooltipConfig.value.type === 'single' && !selected) { tooltipVisible.value = false; return; }
            if (catIndex >= 0 && catIndex < categoryCount) {
                hoverCategoryIndex.value = catIndex;
                updateTooltipData(catIndex, selected?.seriesIndex);
                render();
            }
            const containerWidth = container.clientWidth;
            const containerHeight = container.clientHeight;
            const mouseX = x;
            const mouseY = y;
            const tooltipEl = tooltipRef.value;
            const tooltipWidth = tooltipEl?.offsetWidth || 150;
            const tooltipHeight = tooltipEl?.offsetHeight || 100;
            let tipX = mouseX + 15;
            let tipY = mouseY + 15;
            if (tipX + tooltipWidth > containerWidth - 5) {
                tipX = mouseX - tooltipWidth - 10;
            }
            if (tipY + tooltipHeight > containerHeight - 5) {
                tipY = mouseY - tooltipHeight - 10;
            }
            if (tipX < 5) {
                tipX = 5;
            }
            if (tipY < 5) {
                tipY = 5;
            }
            tipX = Math.min(tipX, containerWidth - tooltipWidth - 5);
            tipY = Math.min(tipY, containerHeight - tooltipHeight - 5);
            tooltipPosition.value = { x: tipX, y: tipY };
            tooltipVisible.value = tooltipConfig.value.show !== false;
        }
        else {
            if (hoverCategoryIndex.value !== -1) {
                hoverCategoryIndex.value = -1;
                tooltipVisible.value = false;
                render();
            }
        }
    };
    const handleMouseMove = (event: MouseEvent) => { if (tooltipConfig.value.trigger !== 'click') updatePointerTooltip(event); };
    const handleMouseLeave = () => {
        if (tooltipConfig.value.trigger === 'click') return;
        hoverCategoryIndex.value = -1;
        render();
        const carouselConfig = mixed25DConfig.value.carousel;
        if (carouselConfig?.enabled && carouselIndex.value >= 0) {
            updateCarouselTooltip(carouselIndex.value);
        }
        else {
            tooltipVisible.value = false;
        }
    };
    const updateTooltipData = (catIndex: number, seriesIndex?: number) => {
        const dataset = option.value.dataset || { dimensions: [], source: [] };
        const dimensions = dataset.dimensions || [];
        const { filteredSource } = processedData.value || {};
        const source = filteredSource || dataset.source || [];
        const series = effectiveSeries(option.value.series || [], dimensions);
        const config = mixed25DConfig.value;
        const metricCfgMap = option.value._metricCfgMap || {};
        const auxiliaryColors = config.colors?.auxiliary || ['#1890ff', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d'];
        const legendIcon = option.value.legend?.icon || 'rect';
        const globalValueSuffix = config.tooltip?.valueSuffix || '';
        if (catIndex < 0 || catIndex >= source.length)
            return;
        const xField = dimensions[0];
        const categoryName = source[catIndex][xField] || '';
        const items: {
            name: string;
            value: number;
            color: string;
            type: string;
            icon: string;
            suffix: string;
        }[] = [];
        for (let idx = 0; idx < series.length; idx++) {
            if (seriesIndex !== undefined && seriesIndex !== idx) continue;
            const s = series[idx] || { type: 'bar', name: dimensions[idx + 1] || `系列${idx + 1}` };
            const name = getSeriesFieldKey(s, idx, dimensions);
            if (!visibleSeries.value.has(name))
                continue;
            if (!hasSeriesField(s, idx, dimensions))
                continue;
            const dimName = getSeriesField(s, idx, dimensions);
            const value = numeric(source[catIndex][dimName]);
            let color = auxiliaryColors[idx % auxiliaryColors.length];
            if (s.type === 'line') {
                if (s.itemStyle?.color)
                    color = s.itemStyle.color;
                else if (s.lineStyle?.color)
                    color = s.lineStyle.color;
            }
            else {
                if (s.itemStyle?.color) {
                    color = s.itemStyle.color;
                }
            }
            const paint = readCanvasPaint(color);
            color = typeof paint === 'string' ? paint : paint?.colorStops[0]?.color || '#1890ff';
            const metricUnit = metricCfgMap[dimName]?.unit || '';
            const seriesSuffix = s.seriesStyle?.valueSuffix !== undefined && s.seriesStyle?.valueSuffix !== ''
                ? s.seriesStyle.valueSuffix
                : '';
            const suffix = metricUnit || seriesSuffix || globalValueSuffix;
            items.push({ name, value, color, type: s.type || 'bar', icon: legendIcon, suffix });
        }
        tooltipData.value = { category: categoryName, items };
    };
    const updateCarouselTooltip = (catIndex: number) => {
        if (catIndex < 0) {
            tooltipVisible.value = false;
            return;
        }
        const { padding, groupWidth } = chartAreaInfo;
        if (!groupWidth)
            return;
        updateTooltipData(catIndex);
        const tooltipEl = tooltipRef.value;
        const tooltipWidth = tooltipEl?.offsetWidth || 150;
        const tooltipHeight = tooltipEl?.offsetHeight || 100;
        const centerX = padding.left + groupWidth * catIndex + groupWidth / 2;
        const topY = padding.top;
        let tipX = centerX - tooltipWidth / 2;
        let tipY = Math.max(5, topY - tooltipHeight - 10);
        const container = mixed25DRef.value;
        if (container) {
            const containerWidth = container.clientWidth;
            const containerHeight = container.clientHeight;
            if (tipX + tooltipWidth > containerWidth - 5) {
                tipX = containerWidth - tooltipWidth - 5;
            }
            if (tipX < 5) {
                tipX = 5;
            }
            if (tipY < 5) {
                tipY = topY + 10;
            }
            if (tipY + tooltipHeight > containerHeight - 5) {
                tipY = containerHeight - tooltipHeight - 5;
            }
        }
        tooltipPosition.value = { x: tipX, y: tipY };
        tooltipVisible.value = true;
    };
    const startCarousel = () => {
        stopCarousel();
        const carouselConfig = mixed25DConfig.value.carousel;
        if (!carouselConfig?.enabled)
            return;
        const categoryCount = processedData.value.filteredSource.length;
        if (categoryCount === 0)
            return;
        const interval = (carouselConfig.interval || 2) * 1000;
        carouselIndex.value = 0;
        render();
        updateCarouselTooltip(0);
        carouselTimer = context.clock.interval(() => {
            carouselIndex.value = (carouselIndex.value + 1) % categoryCount;
            render();
            updateCarouselTooltip(carouselIndex.value);
        }, interval);
    };
    const stopCarousel = () => {
        if (carouselTimer) {
            context.clock.clearInterval(carouselTimer);
            carouselTimer = null;
        }
        carouselIndex.value = -1;
        tooltipVisible.value = false;
    };
    const hit = (event: MouseEvent) => {
        const host = mixed25DRef.value;
        if (!host)
            return null;
        const rect = host.getBoundingClientRect(), x = (event.clientX - rect.left) * host.clientWidth / rect.width, y = (event.clientY - rect.top) * host.clientHeight / rect.height;
        if (lastLegendHitBoxes.value.some(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) return null;
        const area = [...barAreas].reverse().find(area => x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height);
        if (!area)
            return null;
        const row = processedData.value.filteredSource[area.dataIndex], dimensions = option.value.dataset.dimensions, series = effectiveSeries(option.value.series || [], dimensions)[area.seriesIndex];
        const field = getSeriesField(series, area.seriesIndex, dimensions);
        return { row, name: row[dimensions[0]], value: numeric(row[field]), dataIndex: area.dataIndex, seriesIndex: area.seriesIndex, seriesName: getFieldDisplayName(field), type: series?.type === 'line' ? 'line' : 'bar' };
    };
    return { tooltipVisible, tooltipData, tooltipStyle, tooltipConfigComputed: tooltipConfig, render, reset: () => { particles = []; particleKeys = ''; particleFrameAt = null; lastLegendHitBoxes.value = []; legendControls.value = []; initVisibleSeries(); }, move: handleMouseMove, leave: handleMouseLeave, click: handleCanvasClick, hit, start: () => { particleFrameAt = null; initVisibleSeries(); startEntryAnimation(); startCarousel(); }, stop: stopCarousel, tools: toolsConfig, containerStyle, zoomStart: dataZoomStart, zoomEnd: dataZoomEnd, legendControls, activateLegend, geometry: () => barAreas };
}
