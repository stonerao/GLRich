import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { comparative, waterfall } from './bars';
import { pieCircle, ringGroup, waterPolo } from './rings';
import { kline } from './kline';
import { chartData, escapeHtml, list, numberOf } from './data';
import { logarithmicFit } from './regression';
import { scatterVisualMaps } from './scatter-visual';
import { markChartPointOrigins } from '../../data/model/chart-origin';
import { triangle } from '../depth/triangle';
import { legendWithData } from '../../runtime/echarts/legend';

export const standardIncludes: Record<string, string[]> = { TriangleBar: ['legend', 'xAxis', 'yAxis', 'grid'], BarComparative: ['legend', 'xAxis', 'yAxis', 'grid'], Waterfall: ['legend', 'xAxis', 'yAxis', 'grid'], ScatterLogarithmicRegression: ['legend', 'xAxis', 'yAxis', 'grid'], RingGroup: ['legend'], PieCircle: [], WaterPolo: [], KLine: ['legend', 'grid', 'xAxis', 'yAxis', 'tooltip', 'dataZoom'] };
function regressionTooltip(value: unknown) {
    const tooltip = record(value);
    return tooltip.formatter ? tooltip : { ...tooltip, formatter: (input: unknown) => list(input).map(point => {
        const content = Array.isArray(point.value) && point.value.length > 1 ? point.value.slice(0, 2).map(escapeHtml).join(' ') : escapeHtml(point.name) + ' ' + escapeHtml(point.value);
        return escapeHtml(point.seriesName) + '：<br />' + content;
    }).join('<br/>') };
}
export function regression(component: ScreenComponent, option: DataRecord): DataRecord {
    if (!Array.isArray(option.dataset)) {
        const data = chartData(component), modelSource = Number(record(component.request).requestDataType) === 3, x = data.channel('x', 0), y = data.channel('y', 1), size = data.channel('size', modelSource ? '' : 2), name = data.channel('itemName', data.channel('name', modelSource ? '' : 3)), group = data.channel('seriesName', '');
        const groups = new Map<string, { value: unknown; rows: [number, number, number | null, unknown][]; origins: { row: unknown; dataIndex: number }[] }>(), fit: [number, number][] = [];
        const original = Array.isArray(component.option.dataset) ? component.option.dataset : record(component.option.dataset).source;
        for (const [index, row] of data.rows.entries()) {
            const xv = numberOf(data.value(row, x)), yv = numberOf(data.value(row, y));
            if (xv === null || yv === null) continue;
            const value = group ? data.value(row, group) : undefined, key = group ? JSON.stringify([typeof value, value]) : '';
            if (!groups.has(key)) groups.set(key, { value, rows: [], origins: [] });
            groups.get(key)!.rows.push([xv, yv, size ? numberOf(data.value(row, size)) : null, name ? data.value(row, name) : undefined]);
            const dataIndex = data.sourceIndices[index];
            groups.get(key)!.origins.push({ row: Array.isArray(original) ? original[dataIndex] : row, dataIndex });
            if (xv > 0) fit.push([xv, yv]);
        }
        if (!groups.size) groups.set('', { value: undefined, rows: [], origins: [] });
        const groupLabel = (value: unknown) => value === null || value === undefined ? '未分组' : value === '' ? '空文本' : String(value);
        const counts = new Map<string, number>();
        for (const item of groups.values()) { const label = group ? groupLabel(item.value) : '观测值'; counts.set(label, (counts.get(label) || 0) + 1); }
        const used = new Set(['对数回归']), datasets: DataRecord[] = [], templates = list(option.series), scatterTemplates = templates.map((item, index) => ({ item, index })).filter(entry => entry.item.type === 'scatter');
        const labels = [x, y, size, name].map(field => field ? data.label(field) : ''), usedDimensions = new Set<string>();
        const dimensions = labels.map((label, index) => {
            const base = label || ['X', 'Y', '气泡大小', '点名称'][index]; let value = base, suffix = 2;
            while (usedDimensions.has(value)) value = `${base} (${suffix++})`; usedDimensions.add(value);
            return { name: value, displayName: label || base };
        });
        const visualGroups: { rows: unknown[][]; templateIndex: number }[] = [];
        const series: DataRecord[] = [...groups.values()].map((item, index) => {
            const label = group ? groupLabel(item.value) : '观测值', typed = (counts.get(label) || 0) > 1 ? `${label} [${item.value === null ? 'null' : typeof item.value}]` : label;
            let title = typed, suffix = 2; while (used.has(title)) title = `${typed} (${suffix++})`; used.add(title);
            datasets.push({ dimensions, source: item.rows, sourceHeader: false });
            const entry = scatterTemplates[index % (scatterTemplates.length || 1)], template = { ...(entry?.item || {}) }; delete template.data; delete template.datasetId;
            visualGroups.push({ rows: item.rows, templateIndex: entry?.index ?? index });
            return { ...template, name: title, type: 'scatter', datasetIndex: index, encode: { x: 0, y: 1, itemName: 3 }, symbolSize: 12 };
        });
        const fitIndex = datasets.length, fitted = logarithmicFit(fit);
        datasets.push({ dimensions: [data.label(x), data.label(y), '回归公式'], source: fitted.rows, sourceHeader: false });
        const line = { ...list(option.series).find(item => item.type === 'line') }; delete line.data; delete line.datasetId;
        series.push({ ...line, type: 'line', name: '对数回归', datasetIndex: fitIndex, encode: { x: 0, y: 1, label: 2, tooltip: 1 }, symbolSize: 0 });
        const visual = scatterVisualMaps(option.visualMap, [x, y, size, name], labels, visualGroups, templates.findIndex(item => item.type === 'line'));
        const result = { ...option, dataset: datasets, series, tooltip: regressionTooltip(option.tooltip), visualMap: visual.visualMap, __visualMapWarning: visual.warning || undefined, __regressionWarning: [...groups.values()].some(item => item.rows.length) ? fitted.warning || undefined : undefined, legend: legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series }) };
        markChartPointOrigins(result, [...groups.values()].map(item => item.origins));
        return result;
    }
    const datasets = list(option.dataset);
    option.series = list(option.series).map((series, index) => {
        const transform = record(record(datasets[Number(series.datasetIndex ?? index)]).transform), group = record(transform.config).eq;
        return { ...series, name: series.name ?? (series.type === 'line' ? '对数回归' : String(group ?? '观测值')) };
    });
    option.tooltip = regressionTooltip(option.tooltip);
    return option;
}
export function applyStandardChart(component: ScreenComponent, option: DataRecord, origins?: WeakMap<object, number>): DataRecord {
    const key = component.key || component.chartConfig?.key || '';
    if (key === 'TriangleBar') return triangle(component, option, origins);
    if (key === 'BarComparative') return comparative(component, option, origins);
    const builder = ({ Waterfall: waterfall, RingGroup: ringGroup, PieCircle: pieCircle, WaterPolo: waterPolo, KLine: kline, ScatterLogarithmicRegression: regression } as Record<string, (component: ScreenComponent, option: DataRecord) => DataRecord>)[key];
    return builder ? builder(component, option) : option;
}
