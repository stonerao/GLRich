import { modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { numeric } from '@w3d/screen-core/analysis';
import { cloneRuntime } from '../scripts/clone';
import { defaultBarSeries } from '../../charts/settings/series';
import { automaticDatasetDimensions, hasIndependentSeriesSource } from '../../charts/settings/series-source';
import { datasetRows } from '../../data/rows';
import { markChartPointOrigins } from '../../data/model/chart-origin';
import { escapeHtml } from '../../charts/standard/data';

export const hybridThemeIncludes: Record<string, string[]> = { Graph: [], Heatmap: ['xAxis', 'yAxis', 'grid'], Sankey: ['legend'], BarLine: ['legend', 'xAxis', 'yAxis', 'grid'] };
export const zeroFlowNoticeId = 'w3d-native-zero-flow-';
const mappedOrigins = new WeakMap<object, { row: unknown; dataIndex: number }[]>();

function uniqueName(base: string, used: Set<string>, suffixes: Map<string, number>) {
    let result = base, suffix = suffixes.get(base) ?? 2;
    // 后缀递增时仍需跳过与原始名称冲突的编号。
    while (used.has(result)) result = `${base} (${suffix++})`;
    used.add(result); suffixes.set(base, suffix);
    return result;
}

function uniqueRelationNames(values: unknown[]) {
    const labels = values.map(value => value === '' ? '空文本' : String(value)), counts = new Map<string, number>(), used = new Set<string>(), suffixes = new Map<string, number>();
    for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
    return labels.map((label, index) => {
        const type = typeof values[index] === 'number' ? '数值' : typeof values[index] === 'string' ? '文本' : typeof values[index];
        const base = (counts.get(label) || 0) > 1 ? `${label} [${type}]` : label;
        return uniqueName(base, used, suffixes);
    });
}

function relationTooltip(value: unknown) {
    const tooltip = record(value);
    if (tooltip.formatter) return tooltip;
    const rich = tooltip.renderMode === 'richText', format = (value: unknown) => rich ? String(value ?? '—') : escapeHtml(value), separator = rich ? '\n' : '<br/>';
    return { ...tooltip, formatter: (input: unknown) => (Array.isArray(input) ? input : [input]).map(value => {
        const point = record(value), data = record(point.data), edge = point.dataType === 'edge' && Object.hasOwn(data, 'sourceLabel') && Object.hasOwn(data, 'targetLabel');
        const title = edge ? `${format(data.sourceLabel)} → ${format(data.targetLabel)}` : format(point.name);
        const measured = typeof tooltip.valueFormatter === 'function' ? tooltip.valueFormatter(point.value) : point.value;
        return title + (measured === null || measured === undefined ? '' : separator + format(measured) + format(tooltip.unit || ''));
    }).join(separator) };
}

function mappedDataset(key: string, dataset: unknown, request: DataRecord, sourceOrigins?: WeakMap<object, number>): DataRecord {
    const nativeField = key === 'Graph' ? 'nodes' : key === 'Sankey' ? 'label' : 'seriesData';
    if (Array.isArray(record(dataset)[nativeField])) return record(dataset);
    const source = Array.isArray(dataset) ? dataset : record(dataset).source;
    const config = record(request.dataModelConfig), mapping = record(config.encodeMapping), aliases = record(config.fieldAliasMap);
    const remote = Number(request.requestDataType ?? 0) !== 0;
    const sections = key === 'Graph' ? ['nodes', 'links', 'categories'] : key === 'Sankey' ? ['label', 'links', 'levels'] : ['xAxis', 'yAxis', 'seriesData'];
    if (!Array.isArray(source)) {
        if (remote && dataset != null && !sections.some(section => Array.isArray(record(dataset)[section]))) throw Error('图表数据结构不匹配，请整理为组件所需的数据结构');
        return record(dataset);
    }
    const required = key === 'Heatmap' ? ['x', 'y', 'value'] : key === 'Graph' ? ['source', 'target'] : ['source', 'target', 'value'];
    const hasField = (value: unknown) => {
        const values = Array.isArray(value) ? value : [value];
        return values.length === 1 && typeof values[0] === 'string' && Boolean(values[0].trim());
    };
    if (remote && required.some(channel => !hasField(mapping[channel]))) throw Error('图表字段映射未完成，请绑定必填字段或整理为组件所需的数据结构');
    const { rows, sourceIndices } = datasetRows(dataset, Number(request.requestDataType) === 3);
    const valueOf = (row: DataRecord, channel: string) => {
        const field = String(mapping[channel]);
        return row[modelFieldName(dataset, field, String(aliases[field] ?? field), name => Object.hasOwn(row, name))];
    };
    const sourcePoint = (index: number) => {
        const row = source[index];
        return { row, dataIndex: row && typeof row === 'object' ? sourceOrigins?.get(row) ?? index : index };
    };
    if (key === 'Heatmap' && mapping.x && mapping.y && mapping.value) {
        const x: unknown[] = [], y: unknown[] = [], xIndices = new Map<unknown, number>(), yIndices = new Map<unknown, number>();
        const axisIndex = (axis: unknown[], indices: Map<unknown, number>, value: unknown) => {
            let index = indices.get(value);
            // 保持原 Set 和 indexOf 对 -0、NaN 的坐标行为。
            if (index === undefined) { index = axis.length; indices.set(value, index); axis.push(value === 0 ? 0 : value); }
            return typeof value === 'number' && Number.isNaN(value) ? -1 : index;
        };
        const result = { xAxis: x, yAxis: y, seriesData: rows.map(row => [axisIndex(x, xIndices, valueOf(row, 'x')), axisIndex(y, yIndices, valueOf(row, 'y')), numeric(valueOf(row, 'value'))]) };
        mappedOrigins.set(result, sourceIndices.map(sourcePoint));
        return result;
    }
    if (!['Graph', 'Sankey'].includes(key) || !mapping.source || !mapping.target || key === 'Sankey' && !mapping.value) return record(dataset);
    const nodes = new Map<string, DataRecord>(), categories = new Map<string, number>(), origins: { row: unknown; dataIndex: number }[] = [];
    const identity = (value: unknown) => {
        if (typeof value !== 'string' && typeof value !== 'number' || typeof value === 'number' && !Number.isFinite(value)) throw Error('关系起点与终点必须使用来源中的文本或数值标识');
        return JSON.stringify([value]);
    };
    const links = rows.map((row, index) => {
        const sourceValue = valueOf(row, 'source'), targetValue = valueOf(row, 'target'), sourceId = identity(sourceValue), targetId = identity(targetValue);
        const category = mapping.category ? valueOf(row, 'category') : undefined, categoryKey = JSON.stringify([category]);
        if (category !== null && category !== undefined && !categories.has(categoryKey)) categories.set(categoryKey, categories.size);
        const value = mapping.value ? numeric(valueOf(row, 'value')) : undefined;
        if (!nodes.has(sourceId)) nodes.set(sourceId, { id: sourceId, name: String(sourceValue), sourceValue, ...(mapping.value ? { value } : {}), ...(category !== null && category !== undefined ? { category: categories.get(categoryKey) } : {}) });
        else {
            const node = nodes.get(sourceId)!;
            if (mapping.value && !Object.hasOwn(node, 'value')) node.value = value;
            if (category !== null && category !== undefined && !Object.hasOwn(node, 'category')) node.category = categories.get(categoryKey);
        }
        if (!nodes.has(targetId)) nodes.set(targetId, { id: targetId, name: String(targetValue), sourceValue: targetValue });
        origins.push(sourcePoint(sourceIndices[index]));
        return { source: sourceId, target: targetId, sourceValue, targetValue, ...(mapping.value ? { value } : {}) };
    });
    const nodeList = [...nodes.values()], nodeNames = uniqueRelationNames(nodeList.map(node => node.sourceValue));
    nodeList.forEach((node, index) => { node.name = nodeNames[index]; });
    const usedLinks = new Set<string>(), linkSuffixes = new Map<string, number>();
    const labelledLinks = links.map(link => {
        const sourceLabel = String(nodes.get(link.source)!.name), targetLabel = String(nodes.get(link.target)!.name), base = `${sourceLabel} → ${targetLabel}`;
        const id = uniqueName(base, usedLinks, linkSuffixes);
        return { ...link, id, sourceLabel, targetLabel };
    });
    const categoryValues = [...categories.keys()].map(name => JSON.parse(name)[0]), categoryNames = uniqueRelationNames(categoryValues);
    const result = key === 'Graph' ? { nodes: nodeList, links: labelledLinks, categories: categoryValues.map((sourceValue, index) => ({ name: categoryNames[index], sourceValue })) } :
        { label: nodeList, links: labelledLinks, ...(record(dataset).levels ? { levels: record(dataset).levels } : {}) };
    mappedOrigins.set(result, origins);
    return result;
}

export function applyHybridChart(component: ScreenComponent, option: DataRecord, sourceOrigins?: WeakMap<object, number>): DataRecord {
    const key = component.key || component.chartConfig?.key;
    if (!['Graph', 'Heatmap', 'Sankey', 'BarLine'].includes(String(key))) return option;
    const series = (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map(record);
    if (key === 'BarLine') {
        if (option.yAxis && !Array.isArray(option.yAxis)) option.yAxis = [{ ...record(option.yAxis) }, { ...record(option.yAxis), position: 'right' }];
        const mode = Number(record(component.request).requestDataType ?? 0);
        const dimensions = automaticDatasetDimensions(option.dataset, [1, 2, 4].includes(mode));
        if ([1, 2, 4].includes(mode) && Array.isArray(dimensions) && dimensions.length > 1 && !series.some(item => hasIndependentSeriesSource(item) || item.type && !['bar', 'line'].includes(String(item.type)))) {
            while (series.length < dimensions.length - 1) series.push(cloneRuntime(defaultBarSeries));
            series.splice(dimensions.length - 1);
        }
        option.series = series.map(item => ({ ...item, yAxisIndex: item.yAxisIndex ?? (item.type === 'line' ? 1 : 0), ...(item.type === 'line' && item.smooth === undefined ? { smooth: false } : {}) }));
        return option;
    }
    const request = record(component.request), remote = Number(request.requestDataType ?? 0) !== 0;
    const dataset = mappedDataset(String(key), option.dataset, request, sourceOrigins), empty = option.dataset === null || remote && option.dataset === undefined;
    const first = series[0];
    if (!first) return option;
    const assign = (destination: string, source: string) => { if (empty || Array.isArray(dataset[source])) first[destination] = empty ? [] : dataset[source]; };
    if (key === 'Graph') {
        assign('data', 'nodes'); assign('links', 'links'); assign('categories', 'categories');
        if ((empty || Array.isArray(dataset.categories)) && !Array.isArray(option.legend) && option.legend !== null) option.legend = { ...record(option.legend), data: (empty ? [] : dataset.categories as unknown[]).map(value => record(value).name) };
    } else if (key === 'Sankey') {
        assign('data', 'label'); assign('links', 'links'); assign('levels', 'levels');
        for (const [index, item] of series.entries()) if (item.type === 'sankey' && Array.isArray(item.links) && item.links.length) {
            const values = item.links.map(link => numeric(record(link).value));
            if (values.some(value => value === null || value < 0)) throw Error('桑基流量需要完整的非负数值，缺测不能作为 0 分配');
            if (values.every(value => value === 0)) {
                // ECharts 5.6 全零桑基会产生 NaN 几何；保留源数据，只在渲染副本显示真实零值状态。
                item.data = []; item.links = [];
                const graphics = Array.isArray(option.graphic) ? [...option.graphic] : option.graphic ? [option.graphic] : [];
                option.graphic = [...graphics, { id: zeroFlowNoticeId + index, type: 'text', left: 'center', top: 'middle', style: { text: (series.length === 1 ? '当前流量' : String(item.name || '系列 ' + (index + 1))) + '合计为 0', fill: record(item.label).color || '#9aa8b7', fontSize: 14 } }];
            }
        }
    } else {
        assign('data', 'seriesData');
        if (Array.isArray(first.data)) first.data = first.data.map(item => {
            const point = record(item);
            if (Array.isArray(item) || Array.isArray(point.value) || !Object.hasOwn(point, 'xIndex') || !Object.hasOwn(point, 'yIndex') || !Object.hasOwn(point, 'value')) return item;
            const { xIndex, yIndex, value, ...extra } = point, coordinates = [xIndex, yIndex, value];
            return Object.keys(extra).length ? { ...extra, value: coordinates } : coordinates;
        });
        for (const name of ['xAxis', 'yAxis']) if (empty || Array.isArray(dataset[name])) {
            const axes = Array.isArray(option[name]) ? [...option[name] as unknown[]] : [option[name]];
            axes[0] = { ...record(axes[0]), type: 'category', data: empty ? [] : dataset[name] };
            option[name] = Array.isArray(option[name]) ? axes : axes[0];
        }
    }
    const origins = mappedOrigins.get(dataset);
    if (origins) { markChartPointOrigins(option, [origins]); if (key !== 'Heatmap') option.tooltip = relationTooltip(option.tooltip); }
    option.series = series;
    return option;
}
