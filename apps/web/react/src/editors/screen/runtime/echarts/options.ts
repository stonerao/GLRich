import { modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import globalTheme from './global-theme.json';
import darkTheme from './themes/dark.json';
import { wrapText, type TextWrapConfig } from './text-wrap';
import { applyChartFamily, applyGradientSeries } from './families';
import { applyHybridChart, hybridThemeIncludes } from './hybrids';
import { applyModelChartBindings, modelChannels } from '../../data/model/binding';
import { applyStandardChart, standardIncludes } from '../../charts/standard/options';
import { defaultPalette, normalizeChartColors as convertColors, renderTheme } from '../../charts/themes/model';
import { cloneRuntime } from '../scripts/clone';
import { chartRuntimeDataset, datasetHeaderCount, datasetRows } from '../../data/rows';
import { transferChartRowOrigin } from '../../data/model/chart-origin';
import { defaultThresholdAxis } from '../../charts/settings/threshold-axis';
import { mergeChartValues } from './values';
export { mergeChartValues } from './values';

const presetModules = import.meta.glob<DataRecord>('./themes/*.json', { eager: true, import: 'default' });
export const chartThemes = Object.fromEntries(Object.entries(presetModules).map(([path, theme]) => [path.split('/').pop()!.replace('.json', '').replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()), theme]));

export function resolveChartTheme(component: ScreenComponent, canvas: DataRecord = {}): DataRecord {
    const own = record(component.theme), independent = own.enabled === true && Boolean(own.themeColor);
    const key = String(independent ? own.themeColor || '' : canvas.chartThemeColor || 'dark');
    const customs = independent ? own.customThemes : canvas.chartCustomThemeColorInfo;
    const custom = Array.isArray(customs) ? customs.find(item => record(item).id === key) : record(customs)[key];
    const fallback = independent ? (own.customThemes ? chartThemes[key] : undefined) || { name: '未找到主题', color: defaultPalette } : chartThemes[key] || darkTheme;
    return renderTheme(record(custom || fallback));
}

export function resolveChartRenderer(option: DataRecord, canvas: DataRecord = {}): 'canvas' | 'svg' {
    return (option.renderer || record(canvas.chartThemeSetting).renderer) === 'svg' ? 'svg' : 'canvas';
}

function applyAxisText(axis: DataRecord) {
    const label = record(axis.axisLabel), config = record(label.__textWrap) as TextWrapConfig;
    const interval = axis.type === 'value' && typeof label.interval === 'number' && label.interval > 0 ? label.interval : 0;
    if (!config.enabled && !interval) return;
    const formatter = label.formatter;
    label.formatter = (value: unknown, index: number) => {
        if (interval && index % (interval + 1) !== 0) return '';
        const text = typeof formatter === 'function' ? formatter(value, index) : typeof formatter === 'string' && formatter ? formatter.replace('{value}', String(value ?? '')) : value;
        return config.enabled ? wrapText(text, config) : text;
    };
    axis.axisLabel = label;
}

function dimensionValue(row: unknown, dimension: unknown, index: number) {
    const key = typeof dimension === 'object' ? record(dimension).name ?? record(dimension).key : dimension;
    return Array.isArray(row) ? row[index] : record(row)[String(key)];
}

function numericValue(row: unknown, dimension: unknown, index: number) {
    const value = dimensionValue(row, dimension, index);
    return typeof value === 'number' ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : 0;
}

function chartTopN(config: DataRecord) {
    const legacy: Record<string, number> = { top3: 3, top5: 5, top10: 10 };
    const value = config.topN === 'custom' ? config.topNValue ?? 5 : legacy[String(config.topN)] ?? config.topN;
    const count = Number(value);
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

export function resolveChartOption(component: ScreenComponent, canvas: DataRecord = {}): DataRecord {
    const option = cloneRuntime(component.option), key = component.key || component.chartConfig?.key || '', hybrid = Object.hasOwn(hybridThemeIncludes, key);
    const standard = Object.hasOwn(standardIncludes, key);
    const includes = standard ? standardIncludes[key] : hybrid ? hybridThemeIncludes[key] : ['legend', 'xAxis', 'yAxis', 'grid', 'title', 'tooltip'];
    if (hybrid && option.backgroundColor === undefined) option.backgroundColor = 'rgba(0,0,0,0)';
    const settings = record(canvas.chartThemeSetting), defaults: DataRecord = {};
    for (const key of includes) if (hybrid || option[key] !== undefined || key === 'tooltip' || key === 'title') defaults[key] = mergeChartValues(record(globalTheme)[key], settings[key] ?? {});
    let resolved = mergeChartValues(defaults, option) as DataRecord;
    if (Array.isArray(resolved.dataset)) resolved.dataset = chartRuntimeDataset(resolved.dataset);
    const dataset = record(resolved.dataset), dimensions = Array.isArray(dataset.dimensions) ? dataset.dimensions : [];
    const sourceOrigins = ['TriangleBar', 'BarComparative', 'Graph', 'Sankey', 'Heatmap'].includes(key) ? new WeakMap<object, number>() : undefined;
    if (sourceOrigins && Array.isArray(dataset.source)) dataset.source.forEach((row, index) => { if (row && typeof row === 'object') sourceOrigins.set(row, index); });
    const modelSource = Number(record(component.request).requestDataType) === 3;
    if (modelSource && Array.isArray(dataset.source) && Array.isArray(dataset.source[0]) && dataset.sourceHeader == null) dataset.sourceHeader = false;
    const sortOrder = record(resolved.barCrossrange).sortOrder, topN = chartTopN(record(resolved.mixed25D));
    if (Array.isArray(dataset.source) && (sortOrder === 'asc' || sortOrder === 'desc' || topN > 0)) {
        const headerCount = datasetHeaderCount(dataset, modelSource);
        let rows = dataset.source.slice(headerCount);
        const axis = (value: unknown) => record(Array.isArray(value) ? value[0] : value);
        const horizontal = axis(resolved.xAxis).type === 'value' && axis(resolved.yAxis).type === 'category';
        const config = record(record(component.request).dataModelConfig), channels = modelSource ? modelChannels(config, key === 'BarComparative' ? false : horizontal) : {}, aliases = record(config.fieldAliasMap);
        const sortDimensions = dimensions.length ? dimensions : datasetRows(dataset, modelSource).dimensions;
        const dimensionName = (dimension: unknown) => typeof dimension === 'object' ? record(dimension).name ?? record(dimension).key : dimension;
        const selected = channels[horizontal ? 'x' : 'y'], mapped = Array.isArray(channels.y) ? channels.y : [channels.y], firstField = (value: unknown) => (Array.isArray(value) ? value : [value]).find((field): field is string => typeof field === 'string' && Boolean(field));
        const metrics = (key === 'BarComparative' ? [firstField(channels.y1) || firstField(mapped[0]) || dimensionName(sortDimensions[1]), firstField(channels.y2) || firstField(mapped[1]) || dimensionName(sortDimensions[2])] : Array.isArray(selected) ? selected : [selected]).filter((field): field is string => typeof field === 'string' && Boolean(field));
        const fields = metrics.length ? metrics.map(field => ({ dimension: field, index: sortDimensions.findIndex(dim => dimensionName(dim) === field) })) : sortDimensions.slice(1).map((dimension, index) => ({ dimension, index: index + 1 }));
        const sortValue = (row: unknown, field: { dimension: unknown; index: number }) => {
            if (!modelSource || !metrics.length) return numericValue(row, field.dimension, field.index);
            const name = String(dimensionName(field.dimension)), alias = String(aliases[name] || name);
            const resolved = modelFieldName(dataset, name, alias, key => Array.isArray(row) ? sortDimensions.some(dimension => dimensionName(dimension) === key) : Object.hasOwn(record(row), key));
            return numericValue(row, resolved, Array.isArray(row) ? sortDimensions.findIndex(dimension => dimensionName(dimension) === resolved) : field.index);
        };
        const category = firstField(channels[horizontal ? 'y' : 'x']), group = firstField(channels.seriesName);
        const categoryAxis = axis(horizontal ? resolved.yAxis : resolved.xAxis);
        if (topN > 0 && modelSource && category && group && categoryAxis.type === 'category') {
            const categories = new Map<string, { rows: unknown[]; total: number; first: number }>();
            for (const row of rows) {
                const alias = String(aliases[category] || category);
                const field = modelFieldName(dataset, category, alias, key => Array.isArray(row) ? sortDimensions.some(dimension => dimensionName(dimension) === key) : Object.hasOwn(record(row), key));
                const value = dimensionValue(row, field, sortDimensions.findIndex(dimension => dimensionName(dimension) === field));
                const key = JSON.stringify([typeof value, value]), entry = categories.get(key) || { rows: [], total: 0, first: 0 };
                const values = fields.map(metric => sortValue(row, metric));
                entry.rows.push(row); entry.total += values.reduce((sum, metric) => sum + metric, 0); entry.first += values[0] ?? 0;
                categories.set(key, entry);
            }
            const selected = [...categories.values()].sort((a, b) => b.total - a.total).slice(0, topN);
            if (sortOrder === 'asc' || sortOrder === 'desc') selected.sort((a, b) => (a.first - b.first) * (sortOrder === 'asc' ? 1 : -1));
            rows = selected.flatMap(entry => entry.rows);
        } else {
            if (topN > 0) {
                rows.sort((a, b) => fields.reduce((sum, field) => sum + sortValue(b, field) - sortValue(a, field), 0));
                rows = rows.slice(0, topN);
            }
            if (sortOrder === 'asc' || sortOrder === 'desc') {
                const first = fields[0] || { dimension: sortDimensions[1], index: 1 };
                rows.sort((a, b) => (sortValue(a, first) - sortValue(b, first)) * (sortOrder === 'asc' ? 1 : -1));
            }
        }
        dataset.source = [...dataset.source.slice(0, headerCount), ...rows]; resolved.dataset = dataset;
    }
    const theme = resolveChartTheme(component, canvas);
    resolved = applyChartFamily(component, applyHybridChart(component, resolved, sourceOrigins), Array.isArray(theme.color) ? theme.color : []);
    resolved = applyStandardChart(component, resolved, sourceOrigins);
    if (!standard) resolved = applyModelChartBindings(component, resolved);
    if (key === 'LineGradientSingle') applyGradientSeries(component, resolved, Array.isArray(theme.color) ? theme.color : []);
    for (const key of ['xAxis', 'yAxis']) {
        if (resolved[key]) { const axes = Array.isArray(resolved[key]) ? resolved[key] as unknown[] : [resolved[key]]; axes.forEach(axis => applyAxisText(record(axis))); }
    }
    const series = Array.isArray(resolved.series) ? resolved.series : resolved.series ? [resolved.series] : [];
    const threshold = record(option.thresholdLine), lines = Array.isArray(threshold.lines) ? threshold.lines.map(record).filter(line => line.value !== null && line.value !== undefined && !Number.isNaN(Number(line.value))) : [];
    if (threshold.show && lines.length && series.length) {
        const last = series.length - 1, defaultAxis = defaultThresholdAxis(key, resolved);
        series[last] = { ...record(series[last]), markLine: { ...record(record(series[last]).markLine), silent: true, symbol: ['none', 'none'], data: lines.map(line => {
            const hasName = typeof line.name === 'string' && line.name.trim() !== '';
            return { [(line.axis || defaultAxis) === 'x' ? 'xAxis' : 'yAxis']: line.value, name: hasName ? line.name : '',
                lineStyle: { color: line.color || '#ff4d4f', width: line.width || 2, type: line.type || 'dashed' },
                label: { show: record(line.label).show ?? false, position: record(line.label).position || 'end', formatter: hasName ? '{b}: {c}' : '{c}', color: line.color || '#ff4d4f', fontSize: 12 } };
        }) } };
    }
    if ((component.key || component.chartConfig?.key) === 'BarStacked') for (const item of series) { const value = record(item); if (!value.stack) value.stack = 'total'; }
    if (series.length) resolved.series = series;
    const tooltip = record(resolved.tooltip);
    if (tooltip.unit && !tooltip.formatter) {
        const suffix = String(tooltip.unit);
        tooltip.valueFormatter = (value: unknown) => String(value ?? '--') + suffix; resolved.tooltip = tooltip;
    }
    const converted = convertColors(resolved) as DataRecord;
    transferChartRowOrigin(resolved, converted);
    return converted;
}

export { chartHasData } from './data-state';
