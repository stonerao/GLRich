import { cell as ref, derive as computed, readCell as unref } from '../state';
import type { CanvasLegendControl, EngineContext } from '../types';
import { Particle } from './Particle';
import { clampNumber, parseLength, parseBarThickness, parseBarGap, hasCustomGapValue, resolveLabelConfig, buildFontString, resolveAxisLimit, applyFormatter, adjustColor, type ChartAreaInfo, type BarLayout } from './utils';
import { bindVerticalBar, bindHorizontalBar, type BarBorder } from './bindHelpers';
import { bindSplitLines, bindAxisLines, bindAxisLabels, type AxisBindOptions } from './bindAxis';
import { bindLegend, type LegendHitBox } from './bindLegend';
import { bindMarkLine } from './bindMarkLine';
import { buildNiceTicks, formatTickValue } from '../axisTicks';
import { finiteExtent, numeric } from '../numeric';
import { originalCarouselDefaults } from '../../../settings/legacy';
import { readBarAppearance } from '../../bar/appearance/model';
import { depthEasing } from '../easing';
import { fitPieText } from '../pie/layout';
import { barPointer, fixedBarViewport } from './viewport';
import { getPrimaryColor, isGradientColor, readCanvasColor } from '../colors';
import { readConicPaint } from '../conic';
export interface TooltipItem {
    name: string;
    value: number;
    color: string;
    suffix?: string;
    icon?: string;
}
export interface TooltipData {
    category: string;
    items: TooltipItem[];
}
export function createEngine(context: EngineContext) {
    const { component: chartConfig, host: bar25DRef, canvas: canvasRef, tooltip: tooltipRef } = context;
    let particles: Particle[] = [];
    let particleSignature = '';
    let particleFrameAt: number | null = null;
    let carouselTimer: number | null = null, activeBar = '';
    let entryStarted: number | null = null;
    const scrollSize = ref({ width: 0, height: 0 });
    let hitRects: { x: number; y: number; width: number; height: number; row: Record<string, unknown>; dataIndex: number; seriesIndex: number; seriesName: string; name: unknown; value: unknown }[] = [];
    const legendVisible = ref<Set<string>>(new Set());
    let legendLabels = new Set<string>();
    let legendPageCount = 0;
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
    const tooltipVisible = ref(false);
    const zoomStart = ref(0), zoomEnd = ref(100);
    const tools = computed(() => chartConfig.value.option.bar25D?.tools || {});
    const containerStyle = computed(() => tools.value.backgroundColor ? { backgroundColor: tools.value.backgroundColor } : {});
    const tooltipPosition = ref({ x: 0, y: 0 });
    const tooltipData = ref<TooltipData>({ category: '', items: [] });
    let chartAreaInfo: ChartAreaInfo = {
        padding: { left: 0, top: 0, right: 0, bottom: 0 },
        chartWidth: 0,
        chartHeight: 0,
        groupWidth: 0,
        categoryCount: 0
    };
    let currentChartData: {
        data: any[];
        valueFields: string[];
        displayFields: string[];
        allNumericValues: number[][];
        categoryField: string;
        colors: any[];
    } = { data: [], valueFields: [], displayFields: [], allNumericValues: [], categoryField: 'name', colors: [] };
    const tooltipConfigComputed = computed(() => {
        const cfg = unref(chartConfig);
        const bar25DConfig = readBarAppearance(cfg?.option?.bar25D) as Record<string, any>;
        return bar25DConfig.tooltip || { show: true };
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
            padding: (cfg.padding ?? 5) + 'px',
            color: cfg.textColor || '#ffffff',
            fontSize: (cfg.fontSize ?? 12) + 'px'
        };
    });
    const resetParticles = () => { particles = []; particleSignature = ''; particleFrameAt = null; };
    const resolveFieldAliasMap = (cfg: any): Record<string, string> => {
        return cfg?.option?._fieldAliasMap || cfg?.request?.dataModelConfig?.fieldAliasMap || {};
    };
    const getSeriesDisplayName = (field: string, aliasMap: Record<string, string>) => {
        return aliasMap?.[field] || field;
    };
    const computeLegendLabels = (data: any[], valueFields: string[], displayFields: string[], categoryField: string, useMultipleColors: boolean) => {
        if (valueFields.length > 1)
            return { mode: 'series' as const, labels: displayFields.map(v => v || '数值') };
        if (useMultipleColors) {
            return {
                mode: 'category' as const,
                labels: data.map((item: any, categoryIndex: number) => (item?.[categoryField] ?? `Item ${categoryIndex + 1}`).toString())
            };
        }
        return { mode: 'single' as const, labels: [displayFields[0] || '数值'] };
    };
    const ensureLegendVisible = (labels: string[]) => {
        const set = legendVisible.value;
        const nextLabels = new Set(labels);
        Array.from(set).forEach(k => { if (!nextLabels.has(k))
            set.delete(k); });
        const single = chartConfig.value.option.legend?.selectedMode === 'single';
        labels.forEach(k => { if (!legendLabels.has(k) && (!single || set.size === 0))
            set.add(k); });
        if (set.size === 0)
            (single ? labels.slice(0, 1) : labels).forEach(k => set.add(k));
        legendLabels = nextLabels;
    };
    const selectLegend = (hit: LegendHitBox) => {
        const cfg = unref(chartConfig);
        const legendConfig = cfg?.option?.legend || {};
        const mode = legendConfig.selectedMode !== undefined ? legendConfig.selectedMode : true;
        if (hit.kind === 'pagerPrev' || hit.kind === 'pagerNext') {
            const pageCount = legendPageCount;
            if (pageCount <= 1)
                return;
            if (hit.kind === 'pagerPrev')
                legendScrollPageIndex.value = Math.max(0, legendScrollPageIndex.value - 1);
            else
                legendScrollPageIndex.value = Math.min(pageCount - 1, legendScrollPageIndex.value + 1);
            return;
        }
        if (hit.kind === 'item' && hit.name) {
            if (mode === false)
                return;
            const set = legendVisible.value;
            if (mode === 'single') {
                legendVisible.value = new Set([hit.name]);
            }
            else {
                if (set.has(hit.name)) {
                    if (set.size > 1)
                        set.delete(hit.name);
                }
                else {
                    set.add(hit.name);
                }
            }
            resetParticles();
        }
        tooltipVisible.value = false;
    };
    const activateLegend = (key: string) => {
        const index = legendControls.value.findIndex(control => control.key === key && !control.disabled);
        const box = lastLegendHitBoxes.value[index];
        if (index < 0 || !box) return;
        selectLegend(box);
    };
    const handleCanvasClick = (event: MouseEvent) => {
        if (!bar25DRef.value) return;
        const { x, y } = barPointer(bar25DRef.value, event);
        const hit = lastLegendHitBoxes.value.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
        if (hit) selectLegend(hit);
        else if (tooltipConfigComputed.value.trigger === 'click') updateTooltipPosition(event);
    };
    const updateTooltipData = (categoryIndex: number, dimIndex?: number) => {
        const cfg = unref(chartConfig);
        const { data, valueFields, displayFields, allNumericValues, categoryField, colors } = currentChartData;
        const bar25DConfig = readBarAppearance(cfg?.option?.bar25D) as Record<string, any>;
        const legendConfig = cfg?.option?.legend || {};
        const tooltipConfig = bar25DConfig.tooltip || { show: true };
        const metricCfgMap = cfg?.option?._metricCfgMap || {};
        const fieldAliasMap = resolveFieldAliasMap(cfg);
        if (categoryIndex < 0 || categoryIndex >= data.length) {
            tooltipVisible.value = false;
            return;
        }
        const item = data[categoryIndex];
        const categoryName = (item?.[categoryField] ?? `Item ${categoryIndex + 1}`).toString();
        const items: TooltipItem[] = [];
        const dimsToShow = dimIndex !== undefined ? [dimIndex] : valueFields.map((_, i) => i);
        const legendMode = valueFields.length > 1 ? 'series' : (bar25DConfig.useMultipleColors !== false ? 'category' : 'single');
        if (legendMode === 'category' && !legendVisible.value.has(categoryName)) {
            tooltipVisible.value = false;
            return;
        }
        dimsToShow.forEach((idx: number) => {
            const field = valueFields[idx];
            const displayField = displayFields[idx] || getSeriesDisplayName(field, fieldAliasMap) || '数值';
            if (legendMode === 'series' && !legendVisible.value.has(displayField))
                return;
            const value = allNumericValues[idx]?.[categoryIndex];
            const colorIndex = bar25DConfig.useMultipleColors === false ? 0 : valueFields.length > 1 ? idx % colors.length : categoryIndex % colors.length;
            const colorConfig = colors[colorIndex] || '#00d4ff';
            const colorStr = getPrimaryColor(colorConfig, '#1890ff');
            const dimensionStyle = bar25DConfig.dimensionStyles?.[idx];
            const metricUnit = metricCfgMap[field]?.unit || '';
            const suffix = metricUnit || dimensionStyle?.valueSuffix || tooltipConfig.valueSuffix || '';
            items.push({
                name: displayField || `维度${idx + 1}`,
                value,
                color: colorStr,
                suffix,
                icon: legendConfig?.icon || 'rect'
            });
        });
        tooltipData.value = { category: categoryName, items };
    };
    const updateTooltipPosition = (event: MouseEvent) => {
        if (!bar25DRef.value)
            return;
        const cfg = unref(chartConfig);
        const bar25DConfig = readBarAppearance(cfg?.option?.bar25D) as Record<string, any>;
        const tooltipConfig = bar25DConfig.tooltip || { show: true };
        if (!tooltipConfig.show) {
            tooltipVisible.value = false;
            return;
        }
        const container = bar25DRef.value;
        const { x, y } = barPointer(container, event);
        if (lastLegendHitBoxes.value.some(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) {
            tooltipVisible.value = false;
            return;
        }
        const { padding, chartWidth, chartHeight, groupWidth, categoryCount } = chartAreaInfo;
        const direction = bar25DConfig.direction === 'horizontal' ? 'horizontal' : 'vertical';
        if (x >= padding.left && x <= padding.left + chartWidth && y >= padding.top && y <= padding.top + chartHeight && categoryCount > 0 && groupWidth > 0) {
            const hovered = [...hitRects].reverse().find(bar => x >= bar.x && x <= bar.x + bar.width && y >= bar.y && y <= bar.y + bar.height);
            if (tooltipConfig.type === 'single' && !hovered) { tooltipVisible.value = false; return; }
            const catIndex = hovered?.dataIndex ?? (direction === 'vertical'
                ? Math.floor((x - padding.left) / groupWidth)
                : Math.floor((y - padding.top) / groupWidth));
            if (catIndex >= 0 && catIndex < categoryCount) {
                updateTooltipData(catIndex, tooltipConfig.type === 'single' ? hovered?.seriesIndex : undefined);
                const scrollX = container.scrollLeft || 0, scrollY = container.scrollTop || 0;
                const mouseX = x - scrollX, mouseY = y - scrollY;
                const tooltipEl = tooltipRef.value;
                const tooltipWidth = tooltipEl?.offsetWidth || 150;
                const tooltipHeight = tooltipEl?.offsetHeight || 100;
                let tipX = mouseX + 15, tipY = mouseY + 15;
                if (tipX + tooltipWidth > container.clientWidth - 5)
                    tipX = mouseX - tooltipWidth - 10;
                if (tipY + tooltipHeight > container.clientHeight - 5)
                    tipY = mouseY - tooltipHeight - 10;
                tipX = Math.max(5, Math.min(tipX, container.clientWidth - tooltipWidth - 5));
                tipY = Math.max(5, Math.min(tipY, container.clientHeight - tooltipHeight - 5));
                tooltipPosition.value = { x: tipX + scrollX, y: tipY + scrollY };
                tooltipVisible.value = true;
            }
            else {
                tooltipVisible.value = false;
            }
        }
        else {
            tooltipVisible.value = false;
        }
    };
    const handleMouseMove = (event: MouseEvent) => { if (tooltipConfigComputed.value.trigger !== 'click') updateTooltipPosition(event); };
    const handleMouseLeave = () => { if (tooltipConfigComputed.value.trigger !== 'click') tooltipVisible.value = false; };
    const bindChart = () => {
        if (!canvasRef.value || !bar25DRef.value)
            return;
        const canvas = canvasRef.value;
        const container = bar25DRef.value;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        const containerWidth = container.clientWidth;
        const containerHeight = container.clientHeight;
        if (containerWidth <= 0 || containerHeight <= 0)
            return;
        const cfg = unref(chartConfig);
        const bar25DConfig = readBarAppearance(cfg?.option?.bar25D) as Record<string, any>;
        const fixedWidth = bar25DConfig.barWidthType === 'fixed';
        const targetWidth = cfg?.attr?.w || 500;
        const targetHeight = cfg?.attr?.h || 300;
        const targetRatio = targetWidth / targetHeight;
        const containerRatio = containerWidth / containerHeight;
        let renderWidth: number, renderHeight: number, offsetX: number, offsetY: number;
        if (fixedWidth) {
            renderWidth = containerWidth; renderHeight = containerHeight; offsetX = 0; offsetY = 0;
        }
        else if (containerRatio > targetRatio) {
            renderHeight = containerHeight;
            renderWidth = containerHeight * targetRatio;
            offsetX = (containerWidth - renderWidth) / 2;
            offsetY = 0;
        }
        else {
            renderWidth = containerWidth;
            renderHeight = containerWidth / targetRatio;
            offsetX = 0;
            offsetY = (containerHeight - renderHeight) / 2;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const viewport = { width: renderWidth, height: renderHeight };
        const rect = { width: renderWidth, height: renderHeight };
        const dataset = cfg?.option?.dataset;
        hitRects = [];
        lastLegendHitBoxes.value = [];
        legendControls.value = [];
        const legendConfig = cfg?.option?.legend || {};
        const rawGridConfig = cfg?.option?.grid || {};
        const gridConfig = Array.isArray(rawGridConfig) ? (rawGridConfig[0] || {}) : rawGridConfig;
        const xAxisConfig = cfg?.option?.xAxis || {};
        const yAxisConfig = cfg?.option?.yAxis || {};
        const dimensionStyles = bar25DConfig.dimensionStyles || [];
        if (!dataset || !Array.isArray(dataset.source) || dataset.source.length === 0) {
            resetParticles();
            return;
        }
        const data = tools.value.dataZoom ? dataset.source.slice(Math.floor(dataset.source.length * zoomStart.value / 100), Math.ceil(dataset.source.length * zoomEnd.value / 100)) : dataset.source;
        if (data[0] !== currentChartData.data[0] || data.at(-1) !== currentChartData.data.at(-1)) resetParticles();
        let dimensions = Array.isArray(dataset.dimensions) && dataset.dimensions.length >= 2 ? dataset.dimensions : ['name', 'value'];
        if (dimensions.length >= 2 && data.length > 0) {
            const firstField = dimensions[0];
            const firstFieldValues = data.map((item: any) => item?.[firstField]).filter((v: any) => v !== undefined && v !== null);
            const isFirstFieldNumeric = firstFieldValues.length > 0 && firstFieldValues.every((v: any) => {
                if (typeof v === 'number')
                    return true;
                if (typeof v === 'string') {
                    const parsed = Number(v);
                    return !Number.isNaN(parsed) && Number.isFinite(parsed);
                }
                return false;
            });
            if (isFirstFieldNumeric) {
                for (let i = 1; i < dimensions.length; i++) {
                    const field = dimensions[i];
                    const fieldValues = data.map((item: any) => item?.[field]).filter((v: any) => v !== undefined && v !== null);
                    const isFieldString = fieldValues.length > 0 && fieldValues.some((v: any) => typeof v === 'string' && (Number.isNaN(Number(v)) || !Number.isFinite(Number(v))));
                    if (isFieldString) {
                        dimensions = [field, ...dimensions.filter((_v: string, idx: number) => idx !== i)];
                        break;
                    }
                }
            }
        }
        const categoryField = dimensions[0];
        const valueFields = dimensions.slice(1);
        const valueFieldCount = valueFields.length || 1;
        const fieldAliasMap = resolveFieldAliasMap(cfg);
        const displayFields = valueFields.map((field: string) => getSeriesDisplayName(field, fieldAliasMap));
        const allNumericValues: number[][] = valueFields.map((field: string) => data.map((item: any) => numeric(item?.[field])));
        const dataExtent = finiteExtent(allNumericValues);
        const dataMax = dataExtent?.max ?? 0;
        const dataMin = dataExtent?.min ?? 0;
        const direction = bar25DConfig.direction === 'horizontal' ? 'horizontal' : 'vertical';
        const barStyle = bar25DConfig.barStyle || 'cube';
        const depth = Number.isFinite(bar25DConfig.depth) ? bar25DConfig.depth : 15;
        const angle = ((Number.isFinite(bar25DConfig.angle) ? bar25DConfig.angle : 45) * Math.PI) / 180;
        const particleConfig = bar25DConfig.particle || {};
        const hasParticleEnabled = dimensionStyles.some((d: any) => d?.showParticle) || particleConfig.enabled;
        const colorsConfig = bar25DConfig.colors || {};
        const textColor = colorsConfig.text || '#bcd3eb';
        const lineColor = colorsConfig.line || '#666666';
        const auxiliaryColors = colorsConfig.auxiliary || ['#1890ff', '#36d399', '#ffef6d', '#ff6b6b', '#36cfc9', '#b37feb', '#4096ff', '#73d13d'];
        let colors: any[] = auxiliaryColors.length > 0
            ? auxiliaryColors.map((c: any) => {
                const paint = readCanvasColor(c);
                if (readConicPaint(c) || isGradientColor(paint) && (paint.type === 'linear' || paint.type === 'radial'))
                    return c;
                const base = typeof c === 'string' ? c : '#1890ff';
                return { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: adjustColor(base, 1.2) }, { offset: 1, color: base }] };
            })
            : [{ type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: '#00d4ff' }, { offset: 1, color: '#0078ff' }] }];
        const labelConfig = resolveLabelConfig(bar25DConfig.label);
        const carousel = { ...originalCarouselDefaults, ...bar25DConfig.carousel };
        currentChartData = { data, valueFields, displayFields, allNumericValues, categoryField, colors };
        const useMultipleColors = bar25DConfig.useMultipleColors !== false;
        const { labels } = computeLegendLabels(data, valueFields, displayFields, categoryField, useMultipleColors);
        ensureLegendVisible(labels);
        const percentBases = allNumericValues.map(values => {
            let total = 0, max = -Infinity;
            values.forEach((value, index) => {
                if (Number.isFinite(value) && (valueFields.length !== 1 || !useMultipleColors || legendVisible.value.has(String(data[index]?.[categoryField] ?? `Item ${index + 1}`)))) {
                    total += value; max = Math.max(max, value);
                }
            });
            return labelConfig.percentBase === 'max' ? max : total;
        });
        const defaultPadding = direction === 'vertical'
            ? { top: rect.height * 0.05, right: rect.width * 0.15, bottom: rect.height * 0.12, left: rect.width * 0.08 }
            : { top: rect.height * 0.08, right: rect.width * 0.15, bottom: rect.height * 0.15, left: rect.width * 0.12 };
        const padding = {
            top: parseLength(gridConfig.top, rect.height, defaultPadding.top),
            right: parseLength(gridConfig.right, rect.width, defaultPadding.right),
            bottom: parseLength(gridConfig.bottom, rect.height, defaultPadding.bottom),
            left: parseLength(gridConfig.left, rect.width, defaultPadding.left)
        };
        if (fixedWidth) {
            padding.right = Math.max(padding.right, depth * Math.cos(angle) + 1);
            padding.top = Math.max(padding.top, depth * Math.sin(angle) + 1);
        }
        const fixedLayout = fixedWidth ? fixedBarViewport(viewport, padding, data.length, valueFieldCount, bar25DConfig) : undefined;
        if (fixedLayout) { rect.width = fixedLayout.width; rect.height = fixedLayout.height; }
        const extent = { width: Math.max(containerWidth, rect.width), height: Math.max(containerHeight, rect.height) };
        const scrollX = fixedWidth ? Math.min(container.scrollLeft || 0, Math.max(0, extent.width - containerWidth)) : 0;
        const scrollY = fixedWidth ? Math.min(container.scrollTop || 0, Math.max(0, extent.height - containerHeight)) : 0;
        container.scrollLeft = scrollX; container.scrollTop = scrollY;
        scrollSize.value = extent;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = containerWidth * dpr; canvas.height = containerHeight * dpr;
        canvas.style.cssText = `width: ${containerWidth}px; height: ${containerHeight}px; display: block; position: absolute; top: ${scrollY}px; left: ${scrollX}px; pointer-events: none;`;
        ctx.scale(dpr, dpr); ctx.translate(offsetX - scrollX, offsetY - scrollY);
        const chartWidth = Math.max(rect.width - padding.left - padding.right, 0);
        const chartHeight = Math.max(rect.height - padding.top - padding.bottom, 0);
        if (chartWidth <= 0 || chartHeight <= 0)
            return;
        let titleBottom: number | undefined;
        if (bar25DConfig.title?.show) {
            const t = bar25DConfig.title;
            ctx.save();
            ctx.translate(scrollX, scrollY);
            ctx.fillStyle = t.color || textColor;
            const fontSize = Math.max(1, Math.min(t.fontSize ?? 24, viewport.height / 3));
            ctx.font = `${t.fontWeight || 'normal'} ${fontSize}px Arial`;
            ctx.textAlign = t.position === 'center' ? 'center' : t.position === 'right' ? 'right' : 'left';
            const titleX = clampNumber(t.position === 'center' ? viewport.width / 2 : t.position === 'right' ? viewport.width - (t.left ?? 30) : (t.left ?? 30), 0, viewport.width);
            ctx.textBaseline = 'top';
            const maxWidth = t.position === 'center' ? Math.min(titleX, viewport.width - titleX) * 2 : t.position === 'right' ? titleX : viewport.width - titleX;
            const text = fitPieText(String(t.text ?? ''), maxWidth, value => ctx.measureText(value).width), metrics = ctx.measureText(text);
            const leftInk = metrics.actualBoundingBoxLeft ?? (t.position === 'center' ? metrics.width / 2 : t.position === 'right' ? metrics.width : 0);
            const rightInk = metrics.actualBoundingBoxRight ?? metrics.width - leftInk;
            const ascent = metrics.actualBoundingBoxAscent ?? 0, descent = metrics.actualBoundingBoxDescent ?? fontSize * 1.3;
            const x = Math.max(leftInk, Math.min(viewport.width - rightInk, titleX));
            const y = Math.max(ascent, Math.min(viewport.height - descent, t.top ?? 15));
            ctx.fillText(text, x, y); titleBottom = y + descent;
            ctx.restore();
        }
        const valueAxisConfig = direction === 'vertical' ? yAxisConfig : xAxisConfig;
        let axisMin = resolveAxisLimit(valueAxisConfig, 'min', dataMin, dataMax, Math.min(0, dataMin));
        let axisMax = resolveAxisLimit(valueAxisConfig, 'max', dataMin, dataMax, dataMax);
        if (!Number.isFinite(axisMin))
            axisMin = 0;
        if (!Number.isFinite(axisMax))
            axisMax = dataMax;
        if (axisMax < axisMin)
            [axisMin, axisMax] = [axisMax, axisMin];
        if (axisMax === axisMin)
            axisMax = axisMin + 1;
        const minCfg = valueAxisConfig?.min;
        const maxCfg = valueAxisConfig?.max;
        const isMinAuto = minCfg == null || minCfg === 'auto' || minCfg === '';
        const isMaxAuto = maxCfg == null || maxCfg === 'auto' || maxCfg === '';
        const intervalCfg = valueAxisConfig?.interval;
        const interval = (() => {
            const n = typeof intervalCfg === 'number' ? intervalCfg : parseFloat(intervalCfg);
            return Number.isFinite(n) && n > 0 ? n : null;
        })();
        const ticksResult = buildNiceTicks({
            min: axisMin,
            max: axisMax,
            maxTicks: 7,
            preferInteger: true,
            step: interval ?? undefined,
            extend: isMinAuto && isMaxAuto
        });
        axisMin = ticksResult.min;
        axisMax = ticksResult.max;
        const axisRange = axisMax - axisMin || 1;
        const getValueRatio = (v: number) => clampNumber((v - axisMin) / axisRange, 0, 1);
        const zeroRatio = getValueRatio(0);
        const availableThickness = direction === 'vertical' ? chartWidth : chartHeight;
        const desiredThicknessBase = fixedLayout?.thickness ?? parseBarThickness(bar25DConfig.barWidth, availableThickness, 20);
        const customGapProvided = hasCustomGapValue(bar25DConfig.barGap);
        const categoryGapConfig = typeof bar25DConfig.categoryGap === 'number' ? bar25DConfig.categoryGap : 30;
        const categoryCount = Math.max(data.length, 1);
        const crowdedAuto = !fixedWidth && categoryGapConfig * Math.max(categoryCount - 1, 0) >= availableThickness;
        const progress = entryStarted === null ? 1 : clampNumber((context.clock.now() - entryStarted) / (Math.max(1, Number(bar25DConfig.animationDuration ?? 10)) * 100), 0, 1);
        const entry = clampNumber((depthEasing[bar25DConfig.animation] || depthEasing.linear)(progress), 0, 1);
        let barLayouts: BarLayout[] = [];
        let barThickness = 0;
        if (customGapProvided || fixedWidth || crowdedAuto) {
            const desiredGapBase = fixedLayout?.gap ?? (customGapProvided ? parseBarGap(bar25DConfig.barGap, desiredThicknessBase, availableThickness, desiredThicknessBase * 0.4) : categoryGapConfig);
            const dimGap = desiredThicknessBase * 0.2;
            const catTotalWidth = desiredThicknessBase * valueFieldCount + dimGap * Math.max(valueFieldCount - 1, 0);
            const totalNeeded = catTotalWidth * categoryCount + desiredGapBase * Math.max(categoryCount - 1, 0);
            const scale = !fixedWidth && totalNeeded > availableThickness ? availableThickness / totalNeeded : 1;
            barThickness = desiredThicknessBase * scale;
            const barGapBetweenDimensions = dimGap * scale;
            const gapThickness = desiredGapBase * scale;
            const categoryCellSize = catTotalWidth * scale;
            const occupied = categoryCellSize * categoryCount + gapThickness * Math.max(categoryCount - 1, 0);
            const startOffset = clampNumber((availableThickness - occupied) / 2, 0, availableThickness);
            barLayouts = data.map((_: any, ci: number) => {
                const catStart = startOffset + ci * (categoryCellSize + gapThickness);
                const catStartRatio = availableThickness > 0 ? catStart / availableThickness : 0;
                const catEndRatio = availableThickness > 0 ? (catStart + categoryCellSize) / availableThickness : catStartRatio;
                const dimLayouts = valueFields.map((_f: string, di: number) => {
                    const dimStart = catStart + di * (barThickness + barGapBetweenDimensions);
                    return { start: dimStart, startRatio: availableThickness > 0 ? dimStart / availableThickness : 0, endRatio: availableThickness > 0 ? (dimStart + barThickness) / availableThickness : 0 };
                });
                return { categoryStart: catStart, categoryStartRatio: catStartRatio, categoryEndRatio: catEndRatio, dimensionLayouts: dimLayouts };
            });
        }
        else {
            const totalCatGap = categoryGapConfig * Math.max(categoryCount - 1, 0);
            const availableForBars = Math.max(availableThickness - totalCatGap, 0);
            const categoryCellSize = categoryCount > 0 ? availableForBars / categoryCount : 0;
            const dimBarWidth = categoryCellSize > 0 ? Math.min(desiredThicknessBase || categoryCellSize / Math.max(valueFieldCount, 1), categoryCellSize / Math.max(valueFieldCount, 1)) : desiredThicknessBase;
            const barGapBetweenDimensions = categoryCellSize > dimBarWidth * valueFieldCount ? (categoryCellSize - dimBarWidth * valueFieldCount) / Math.max(valueFieldCount + 1, 2) : 0;
            barThickness = dimBarWidth > 0 ? dimBarWidth : categoryCellSize / Math.max(valueFieldCount, 1);
            const occupied = categoryCellSize * categoryCount + categoryGapConfig * Math.max(categoryCount - 1, 0);
            const startOffset = clampNumber((availableThickness - occupied) / 2, 0, availableThickness);
            barLayouts = data.map((_: any, ci: number) => {
                const catStart = startOffset + ci * (categoryCellSize + categoryGapConfig);
                const catStartRatio = availableThickness > 0 ? catStart / availableThickness : 0;
                const catEndRatio = availableThickness > 0 ? (catStart + categoryCellSize) / availableThickness : catStartRatio;
                const totalDimWidth = barThickness * valueFieldCount + barGapBetweenDimensions * Math.max(valueFieldCount - 1, 0);
                const dimStartOffset = (categoryCellSize - totalDimWidth) / 2;
                const dimLayouts = valueFields.map((_f: string, di: number) => {
                    const dimStart = catStart + dimStartOffset + di * (barThickness + barGapBetweenDimensions);
                    return { start: dimStart, startRatio: availableThickness > 0 ? dimStart / availableThickness : 0, endRatio: availableThickness > 0 ? (dimStart + barThickness) / availableThickness : 0 };
                });
                return { categoryStart: catStart, categoryStartRatio: catStartRatio, categoryEndRatio: catEndRatio, dimensionLayouts: dimLayouts };
            });
        }
        const groupWidth = direction === 'vertical' ? (categoryCount > 0 ? chartWidth / categoryCount : chartWidth) : (categoryCount > 0 ? chartHeight / categoryCount : chartHeight);
        chartAreaInfo = { padding: { ...padding, left: padding.left + offsetX, top: padding.top + offsetY }, chartWidth, chartHeight, groupWidth, categoryCount };
        const tickValues: number[] = ticksResult.ticks;
        const tickPrecision = ticksResult.precision;
        const axisLabelCfg = valueAxisConfig?.axisLabel || {};
        const axisLabelFormatter = axisLabelCfg?.formatter;
        const valueAxisTickFormatter = (value: number) => {
            const baseText = formatTickValue(value, tickPrecision);
            if (typeof axisLabelFormatter === 'string') {
                return axisLabelFormatter.replace('{value}', baseText);
            }
            if (typeof axisLabelFormatter === 'function') {
                try {
                    const result = axisLabelFormatter(value);
                    return typeof result === 'string' ? result : baseText;
                }
                catch (error) {
                    console.warn('[Bar25D] Axis formatter error:', error);
                    return baseText;
                }
            }
            return baseText;
        };
        const axisOptions: AxisBindOptions = { ctx, direction, padding, chartWidth, chartHeight, xAxisConfig, yAxisConfig, textColor, lineColor, tickValues, valueAxisTickFormatter, getValueRatio, barLayouts, data, categoryField };
        ctx.save();
        if (fixedWidth && scrollY > 0) {
            const legendHeight = legendConfig.show === false ? 0 : Math.max(legendConfig.itemHeight || 14, legendConfig.textStyle?.fontSize || 12) + 18;
            const top = Math.max(padding.top - depth, (titleBottom ?? 0) + legendHeight);
            ctx.beginPath(); ctx.rect(scrollX, scrollY + top, viewport.width, Math.max(0, viewport.height - top)); ctx.clip();
        }
        bindSplitLines(axisOptions);
        bindAxisLines(axisOptions);
        bindAxisLabels(axisOptions);
        const horizontalBars: Array<{
            orderKey: number;
            x: number;
            y: number;
            width: number;
            height: number;
            color: any;
            depth: number;
            angle: number;
            barStyle: 'cube' | 'cylinder';
            border: BarBorder;
        }> = [];
        const barLabels: Array<{
            text: string;
            x: number;
            y: number;
            color: string;
            font: string;
            textAlign: CanvasTextAlign;
            textBaseline: CanvasTextBaseline;
        }> = [];
        const particleBars: Array<{ index: number; series: number; category: number; x: number; y: number; width: number; height: number; value: number }> = [];
        hitRects = [];
        data.forEach((_item: any, categoryIndex: number) => {
            const layout = barLayouts[categoryIndex];
            const categoryName = (data[categoryIndex]?.[categoryField] ?? `Item ${categoryIndex + 1}`).toString();
            if (valueFields.length === 1 && useMultipleColors && !legendVisible.value.has(categoryName))
                return;
            valueFields.forEach((field: string, dimIndex: number) => {
                const displayField = displayFields[dimIndex] || getSeriesDisplayName(field, fieldAliasMap) || '数值';
                if (valueFields.length > 1 && !legendVisible.value.has(displayField))
                    return;
                const value = allNumericValues[dimIndex][categoryIndex];
                if (!Number.isFinite(value)) return;
                const ratio = zeroRatio + (getValueRatio(value) - zeroRatio) * entry;
                const colorIndex = !useMultipleColors ? 0 : valueFields.length > 1 ? dimIndex % colors.length : categoryIndex % colors.length;
                const carouselActive = carousel.enabled && activeBar === `${categoryIndex}:${dimIndex}`;
                const highlightColor = carousel.highlightColor === 'auto' ? colorsConfig.selected || '#ffef6d' : carousel.highlightColor;
                const color = carouselActive ? highlightColor : colors[colorIndex] || '#00d4ff';
                const dimLayout = layout.dimensionLayouts[dimIndex];
                const dimStyle = dimensionStyles[dimIndex] || {};
                const showLabel = dimStyle.showLabel !== undefined ? dimStyle.showLabel : (labelConfig.showValue !== undefined ? labelConfig.showValue : true);
                const rawLabelColor = dimStyle.labelColor || labelConfig.valueColor;
                const labelColor = carouselActive ? carousel.labelColor : (!rawLabelColor || rawLabelColor === 'auto') ? '#ffffff' : rawLabelColor;
                const labelFontSize = carouselActive ? carousel.labelFontSize ?? 12 : dimStyle.labelFontSize || labelConfig.valueFontSize || 12;
                const labelFontWeight = dimStyle.labelFontWeight || labelConfig.valueFontWeight || 'normal';
                const labelPosition = dimStyle.labelPosition || labelConfig.labelPosition || 'top';
                const appendLabels = (x: number, y: number, textAlign: CanvasTextAlign, textBaseline: CanvasTextBaseline) => {
                    const decimals = cfg?.option?._metricCfgMap?.[field]?.decimals;
                    const formatted = typeof decimals === 'number' ? Number(value.toFixed(decimals)) : value;
                    if (showLabel) barLabels.push({
                        text: applyFormatter(formatted, labelConfig.valueFormatter),
                        x: x + (labelConfig.valueOffsetX ?? 0), y: y + (labelConfig.valueOffsetY ?? 0),
                        color: labelColor,
                        font: buildFontString({ fontWeight: labelFontWeight, fontSize: labelFontSize, fontFamily: labelConfig.valueFontFamily }, labelFontSize, labelConfig.valueFontFamily),
                        textAlign, textBaseline
                    });
                    if (labelConfig.showPercent) {
                        const base = percentBases[dimIndex], digits = Math.min(6, Math.max(0, Math.trunc(labelConfig.percentDigits ?? 1)));
                        const percent = Number.isFinite(base) && base !== 0 ? applyFormatter(value / base * 100, labelConfig.percentFormatter, digits) : '—';
                        const fontSize = carouselActive ? carousel.labelFontSize ?? 12 : labelConfig.percentFontSize ?? 12;
                        const lineSpacing = direction === 'vertical' ? -(labelFontSize + 4) : fontSize + 4;
                        barLabels.push({
                            text: percent, x: x + (labelConfig.percentOffsetX ?? 0), y: y + (showLabel ? lineSpacing : 0) + (labelConfig.percentOffsetY ?? 0),
                            color: carouselActive ? carousel.labelColor : labelConfig.percentColor,
                            font: buildFontString({ fontWeight: labelConfig.percentFontWeight, fontSize, fontFamily: labelConfig.percentFontFamily }, fontSize, labelConfig.percentFontFamily),
                            textAlign, textBaseline
                        });
                    }
                };
                if (direction === 'vertical') {
                    const x = padding.left + dimLayout.start;
                    const barHeight = Math.abs(ratio - zeroRatio) * chartHeight;
                    const y = padding.top + chartHeight * (1 - Math.max(ratio, zeroRatio));
                    hitRects.push({ x: x + offsetX, y: y + offsetY - (barHeight ? 0 : 2), width: barThickness, height: Math.max(4, barHeight), row: _item, dataIndex: categoryIndex, seriesIndex: dimIndex, seriesName: displayField, name: _item[categoryField], value: _item[field] });
                    bindVerticalBar({ ctx, x, y, width: barThickness, height: barHeight, color, depth, angle, barStyle: barStyle as 'cube' | 'cylinder', border: dimStyle });
                    particleBars.push({ index: categoryIndex * valueFieldCount + dimIndex, series: dimIndex, category: categoryIndex, x, y, width: barThickness, height: barHeight, value });
                    if (showLabel || labelConfig.showPercent) {
                        const depthOffsetX = depth * Math.cos(angle) / 2;
                        const labelX = x + barThickness / 2 + depthOffsetX;
                        let labelY: number;
                        if (labelPosition === 'inside') {
                            labelY = y + barHeight / 2;
                        }
                        else if (labelPosition === 'bottom') {
                            labelY = padding.top + chartHeight - 8;
                        }
                        else {
                            labelY = y - 8;
                        }
                        appendLabels(labelX, labelY, 'center', labelPosition === 'inside' ? 'middle' : 'bottom');
                    }
                }
                else {
                    const y = padding.top + dimLayout.start;
                    const barLength = Math.abs(ratio - zeroRatio) * chartWidth;
                    const barX = padding.left + Math.min(ratio, zeroRatio) * chartWidth;
                    hitRects.push({ x: barX + offsetX - (barLength ? 0 : 2), y: y + offsetY, width: Math.max(4, barLength), height: barThickness, row: _item, dataIndex: categoryIndex, seriesIndex: dimIndex, seriesName: displayField, name: _item[categoryField], value: _item[field] });
                    particleBars.push({ index: categoryIndex * valueFieldCount + dimIndex, series: dimIndex, category: categoryIndex, x: barX, y, width: barLength, height: barThickness, value });
                    const depthOffsetY = depth * Math.sin(angle);
                    horizontalBars.push({
                        orderKey: y - depthOffsetY,
                        x: barX,
                        y,
                        width: barLength,
                        height: barThickness,
                        color,
                        depth,
                        angle,
                        barStyle: barStyle as 'cube' | 'cylinder', border: dimStyle
                    });
                    if (showLabel || labelConfig.showPercent) {
                        let labelX: number;
                        let labelAlign: CanvasTextAlign;
                        if (labelPosition === 'inside') {
                            labelX = barX + barLength / 2;
                            labelAlign = 'center';
                        }
                        else if (labelPosition === 'bottom') {
                            labelX = barX + 8;
                            labelAlign = 'left';
                        }
                        else {
                            labelX = value < 0 ? barX - 8 : barX + barLength + 8;
                            labelAlign = value < 0 ? 'right' : 'left';
                        }
                        appendLabels(labelX, y + barThickness / 2, labelAlign, 'middle');
                    }
                }
            });
        });
        if (direction === 'horizontal' && horizontalBars.length > 0) {
            horizontalBars
                .sort((a, b) => b.orderKey - a.orderKey)
                .forEach(item => {
                bindHorizontalBar({
                    ctx,
                    x: item.x,
                    y: item.y,
                    width: item.width,
                    height: item.height,
                    color: item.color,
                    depth: item.depth,
                    angle: item.angle,
                    barStyle: item.barStyle, border: item.border
                });
            });
        }
        if (barLabels.length > 0) {
            barLabels.forEach(item => {
                ctx.save();
                ctx.fillStyle = item.color;
                ctx.font = item.font;
                ctx.textAlign = item.textAlign;
                ctx.textBaseline = item.textBaseline;
                ctx.fillText(item.text, item.x, item.y);
                ctx.restore();
            });
        }
        const markLines: any[] = [...(bar25DConfig.markLines || [])];
        if (Array.isArray(dimensionStyles)) {
            dimensionStyles.forEach((dimStyle: any, dimIndex: number) => {
                if (Array.isArray(dimStyle?.thresholdLines)) {
                    dimStyle.thresholdLines.forEach((line: any) => {
                        if (line.show !== false && typeof line.value === 'number') {
                            markLines.push({
                                show: true,
                                name: displayFields[dimIndex] || `维度${dimIndex + 1}`,
                                value: line.value,
                                lineStyle: {
                                    color: line.color || '#ff4d4f',
                                    width: 2,
                                    type: 'dashed'
                                },
                                label: {
                                    show: line.showLabel !== false,
                                    position: 'end',
                                    color: line.color || '#ff4d4f',
                                    fontSize: 12,
                                    formatter: '{value}'
                                }
                            });
                        }
                    });
                }
                else if (dimStyle?.showThreshold && typeof dimStyle.thresholdValue === 'number') {
                    markLines.push({
                        show: true,
                        name: displayFields[dimIndex] || `维度${dimIndex + 1}`,
                        value: dimStyle.thresholdValue,
                        lineStyle: {
                            color: dimStyle.thresholdColor || '#ff4d4f',
                            width: 2,
                            type: 'dashed'
                        },
                        label: {
                            show: true,
                            position: 'end',
                            color: dimStyle.thresholdColor || '#ff4d4f',
                            fontSize: 12,
                            formatter: '{value}'
                        }
                    });
                }
            });
        }
        const filteredMarkLines = valueFields.length > 1
            ? markLines.filter((ml: any) => legendVisible.value.has(ml?.name || ''))
            : markLines;
        bindMarkLine({ ctx, direction, padding, chartWidth, chartHeight, markLines: filteredMarkLines, getValueRatio, textColor });
        ctx.restore();
        if (hasParticleEnabled) {
            const particleCount = Math.max(0, Math.trunc(particleConfig.count ?? 15));
            const vertical = direction === 'vertical';
            const plans = particleBars.filter(bar => bar.width > 0 && bar.height > 0 && (dimensionStyles[bar.series]?.showParticle || particleConfig.enabled)).map(bar => {
                const style = dimensionStyles[bar.series] || {};
                const color = colors[(!useMultipleColors ? 0 : valueFields.length > 1 ? bar.series : bar.category) % colors.length];
                const configuredColor = style.particleColor || particleConfig.color || '#ffffff';
                const config = {
                    size: style.particleSize ?? particleConfig.size ?? 2,
                    color: configuredColor === 'auto' ? getPrimaryColor(color, '#ffffff') : configuredColor,
                    style: style.particleStyle || particleConfig.style || 'circle',
                    minSpeed: style.particleMinSpeed ?? particleConfig.minSpeed ?? 0.5,
                    maxSpeed: style.particleMaxSpeed ?? particleConfig.maxSpeed ?? 2,
                    speed: style.particleSpeed ?? particleConfig.speed ?? 1
                };
                const low = vertical ? (bar.y - padding.top) / chartHeight : (bar.x - padding.left) / chartWidth;
                const high = low + (vertical ? bar.height / chartHeight : bar.width / chartWidth);
                const startsHigh = vertical === (bar.value > 0);
                return { bar, config, start: startsHigh ? high : low, end: startsHigh ? low : high,
                    min: vertical ? (bar.x - padding.left) / chartWidth : (bar.y - padding.top) / chartHeight,
                    max: vertical ? (bar.x + bar.width - padding.left) / chartWidth : (bar.y + bar.height - padding.top) / chartHeight };
            });
            const signature = JSON.stringify([particleCount, direction, plans.map(plan => [plan.bar.index, plan.config])]);
            if (signature !== particleSignature) {
                resetParticles(); particleSignature = signature;
                for (const plan of plans) {
                    for (let i = 0; i < particleCount; i++) {
                        const cross = plan.min + Math.random() * (plan.max - plan.min);
                        const along = plan.start + Math.random() * (plan.end - plan.start);
                        particles.push(new Particle(vertical ? cross : along, vertical ? along : cross, plan.start, plan.end, plan.min, plan.max, plan.config, vertical, plan.bar.index));
                    }
                }
            }
            const now = context.clock.now(), elapsed = particleFrameAt === null ? 0 : now - particleFrameAt;
            particleFrameAt = now;
            const byIndex = new Map(plans.map(plan => [plan.bar.index, plan]));
            ctx.save();
            if (fixedWidth && scrollY > 0) {
                const top = Math.max(padding.top, (titleBottom ?? 0) + (legendConfig.show === false ? 0 : Math.max(legendConfig.itemHeight || 14, legendConfig.textStyle?.fontSize || 12) + 18));
                ctx.beginPath(); ctx.rect(scrollX, scrollY + top, viewport.width, Math.max(0, viewport.height - top)); ctx.clip();
            }
            for (const particle of particles) {
                const plan = byIndex.get(particle.barIndex)!;
                particle.startYRatio = plan.start; particle.maxYRatio = plan.end;
                particle.minXRatio = plan.min; particle.maxXRatio = plan.max;
                particle.update(plan.config, rect, elapsed);
                particle.updatePosition(rect, padding, chartWidth, chartHeight);
                ctx.save(); ctx.beginPath();
                ctx.rect(plan.bar.x, plan.bar.y, plan.bar.width, plan.bar.height); ctx.clip();
                particle.draw(ctx); ctx.restore();
            }
            ctx.restore();
        }
        else resetParticles();
        ctx.save(); ctx.translate(scrollX, scrollY);
        const legendResult = bindLegend({
            ctx, rect: viewport, legendConfig, valueFields: displayFields, colors, data, categoryField, useMultipleColors,
            textColor, visibleSet: legendVisible.value, pageIndex: legendScrollPageIndex.value, headerBottom: titleBottom
        });
        ctx.restore();
        lastLegendHitBoxes.value = legendResult.hitBoxes.map(box => ({ ...box, x: box.x + offsetX + scrollX, y: box.y + offsetY + scrollY }));
        legendScrollPageIndex.value = legendResult.pageIndex;
        legendPageCount = legendResult.pageCount;
        legendControls.value = lastLegendHitBoxes.value.map((box, index) => ({
            key: box.kind === 'item' ? 'item-' + box.name + '-' + index : box.kind,
            label: box.kind === 'item' ? '图例 ' + box.name : box.kind === 'pagerPrev' ? '上一页图例' : '下一页图例',
            description: box.kind === 'item' ? box.name + (legendVisible.value.has(box.name || '') ? ' 已显示' : ' 已隐藏') : `第${legendResult.pageIndex + 1}页，共${legendPageCount}页`,
            x: box.x, y: box.y, width: box.w, height: box.h,
            pressed: box.kind === 'item' ? legendVisible.value.has(box.name || '') : undefined,
            disabled: box.kind === 'item' ? legendConfig.selectedMode === false : box.kind === 'pagerPrev' ? legendResult.pageIndex === 0 : legendResult.pageIndex >= legendPageCount - 1
        }));
    };
    const hit = (event: MouseEvent) => {
        const host = bar25DRef.value; if (!host) return null;
        const { x, y } = barPointer(host, event);
        if (lastLegendHitBoxes.value.some(box => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) return null;
        return [...hitRects].reverse().find(hit => x >= hit.x && x <= hit.x + hit.width && y >= hit.y && y <= hit.y + hit.height) || null;
    };
    const stop = () => {
        resetParticles();
        if (carouselTimer !== null) context.clock.clearInterval(carouselTimer);
        carouselTimer = null; activeBar = ''; entryStarted = null;
    };
    const start = () => {
        stop();
        const config = readBarAppearance(chartConfig.value.option.bar25D) as Record<string, any>;
        entryStarted = config.animation === 'none' ? null : context.clock.now();
        const carousel = { ...originalCarouselDefaults, ...config.carousel };
        if (!carousel.enabled) return;
        bindChart();
        const key = (bar: typeof hitRects[number]) => `${bar.dataIndex}:${bar.seriesIndex}`;
        activeBar = hitRects[0] ? key(hitRects[0]) : '';
        carouselTimer = context.clock.interval(() => {
            const current = hitRects.findIndex(bar => key(bar) === activeBar), next = hitRects[(current + 1) % hitRects.length];
            activeBar = next ? key(next) : ''; bindChart();
        }, (carousel.interval ?? 2) * 1000);
    };
    return { tooltipVisible, tooltipData, tooltipStyle, tooltipConfigComputed, render: bindChart, reset: () => { resetParticles(); hitRects = []; lastLegendHitBoxes.value = []; legendControls.value = []; tooltipVisible.value = false; tooltipData.value = { category: '', items: [] }; scrollSize.value = { width: bar25DRef.value?.clientWidth || 0, height: bar25DRef.value?.clientHeight || 0 }; }, move: handleMouseMove, leave: handleMouseLeave, click: handleCanvasClick, hit, start, stop, tools, containerStyle, zoomStart, zoomEnd, scrollSize, legendControls, activateLegend, geometry: () => hitRects };
}
