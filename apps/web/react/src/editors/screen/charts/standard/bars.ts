import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { format } from 'echarts/core';
import { chartData, display, escapeHtml, list, numberOf } from './data';
import { normalizeChartColors } from '../themes/model';
import { createWaterfallSeries, readWaterfallColors, readWaterfallConfig } from './waterfall/model';
import { paintWaterfall } from './waterfall/paint';
import { legendWithData } from '../../runtime/echarts/legend';

export function comparative(component: ScreenComponent, option: DataRecord, origins?: WeakMap<object, number>): DataRecord {
    const data = chartData(component, option.dataset, origins), mapped = Array.isArray(data.channels.y) ? data.channels.y : [data.channels.y], category = data.channel('x', 0), positive = data.channel('y1', typeof mapped[0] === 'string' && mapped[0] ? mapped[0] : 1), negative = data.channel('y2', typeof mapped[1] === 'string' && mapped[1] ? mapped[1] : 2), horizontal = option.direction === 'horizontal';
    const originals = data.rows.map(row => [data.value(row, positive), data.value(row, negative)]), values = originals.flat().map(numberOf).filter((value): value is number => value !== null);
    const maximum = values.reduce((result, value) => Math.max(result, Math.abs(value)), 0), rawStep = maximum * 1.08 / (maximum >= 10000 ? 4 : maximum >= 100 ? 3 : 2), exponent = Math.pow(10, Math.floor(Math.log10(rawStep || 1))), fraction = rawStep / exponent;
    const interval = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * exponent, extent = maximum ? Math.ceil(maximum * 1.08 / interval) * interval : 100;
    const categoryAxis = { ...list(horizontal ? option.yAxis : option.xAxis)[0], type: 'category', data: data.rows.map(row => display(data.value(row, category))) };
    const originalAxis = list(horizontal ? option.xAxis : option.yAxis)[0] || {}, axisLabel = record(originalAxis.axisLabel), axisFormatter = axisLabel.formatter;
    const hasNegative = originals.some(([, value]) => { const numeric = numberOf(value); return numeric !== null && numeric < 0; });
    const valueAxis = { ...originalAxis, type: 'value', min: -extent, max: extent, interval: maximum ? interval : 50, axisLabel: { ...axisLabel, formatter: (value: number, index: number) => {
        const shown = !hasNegative && value < 0 ? Math.abs(value) : value;
        return typeof axisFormatter === 'function' ? axisFormatter(shown, index) : typeof axisFormatter === 'string' ? axisFormatter.replace('{value}', String(shown)) : String(shown);
    } } };
    const templates = list(option.series), series = [positive, negative].map((field, index) => {
        const template = templates[index] || templates[0] || {}, label = record(template.label);
        const formatter = label.formatter;
        return { ...template, type: 'bar', name: template.name || data.label(field), barGap: '-100%', barWidth: template.barWidth ?? 15,
            data: data.rows.map((row, dataIndex) => { const rawValue = data.value(row, field), value = numberOf(rawValue); return { value: value === null ? null : index ? -Math.abs(value) : value, rawValue, rawName: data.value(row, category), row, originalIndex: data.sourceIndices[dataIndex] }; }), encode: undefined,
            label: { ...label, position: label.position || (horizontal ? index ? 'left' : 'right' : index ? 'bottom' : 'top'), formatter: (input: unknown) => {
                const params = record(input), point = record(params.data), raw = Object.hasOwn(point, 'rawValue') ? point.rawValue : params.value;
                const restored = { ...params, value: raw, data: point.row ?? params.data, $vars: ['seriesName', 'name', 'value'] };
                if (typeof formatter === 'function') return formatter(restored);
                if (typeof formatter !== 'string' || !formatter) return display(raw);
                return format.formatTpl(formatter, restored).replace(/\{@([^}]+)\}/g, (_match, dimension: string) => {
                    const column = /^\[\d+\]$/.test(dimension) ? data.dimensions[Number(dimension.slice(1, -1))] : dimension;
                    const value = column ? data.value(record(point.row), column) : undefined;
                    return value === null || value === undefined ? '' : String(value);
                });
            } } };
    });
    const tooltip = record(option.tooltip), tooltipFormatter = tooltip.formatter;
    return { ...option, dataset: undefined, xAxis: horizontal ? valueAxis : categoryAxis, yAxis: horizontal ? categoryAxis : valueAxis, series,
        legend: legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series }), tooltip: { ...tooltip, formatter: (input: unknown, ticket: string, callback: unknown) => {
            const points = list(input);
            if (!points.length) return '';
            const restored: Array<DataRecord & { $vars: string[] }> = points.map(point => {
                const item = record(point.data);
                return { ...point, value: Object.hasOwn(item, 'rawValue') ? item.rawValue : point.value, data: item.row ?? point.data,
                    $vars: Array.isArray(point.$vars) ? point.$vars.filter((value): value is string => typeof value === 'string') : ['seriesName', 'name', 'value'] };
            });
            if (typeof tooltipFormatter === 'function') {
                if (Array.isArray(input)) return tooltipFormatter(restored, ticket, callback);
                const point = points[0], item = record(point.data);
                if (!Object.hasOwn(item, 'row') || !Object.hasOwn(item, 'rawValue')) return tooltipFormatter(point, ticket, callback);
                const row = record(item.row), original = data.value(row, negative), numeric = numberOf(original);
                const negativeField = data.key(row, negative), legacyRow = { ...row, [negativeField]: numeric === null ? null : -Math.abs(numeric), [`_original_${negativeField}`]: original };
                const indexOf = (field: string) => { const index = data.dimensions.indexOf(data.key(row, field)); return index < 0 ? data.dimensions.indexOf(field) : index; };
                const categoryIndex = indexOf(category), metricIndex = indexOf(Number(point.seriesIndex) === 1 ? negative : positive);
                const encode = horizontal ? { x: [metricIndex], y: [categoryIndex] } : { x: [categoryIndex], y: [metricIndex] };
                return tooltipFormatter({ ...point, value: legacyRow, data: legacyRow, dimensionNames: data.dimensions, encode }, ticket, callback);
            }
            if (typeof tooltipFormatter === 'string' && tooltipFormatter) return format.formatTpl(tooltipFormatter, restored, true);
            const index = Number(points[0].dataIndex ?? 0);
            return escapeHtml(data.value(data.rows[index] || {}, category)) + restored.map(point => {
                const value = tooltip.unit ? String(point.value ?? '--') + String(tooltip.unit) : typeof tooltip.valueFormatter === 'function' ? tooltip.valueFormatter(point.value, point.dataIndex) : point.value;
                return '<br/>' + escapeHtml(point.seriesName) + ': ' + escapeHtml(value);
            }).join('');
        } } };
}

export interface WaterfallPoint { name: unknown; value: number | null; start: number | null; end: number | null; total: boolean; row?: DataRecord; dataIndex: number; color: unknown }
export function waterfallPoints(component: ScreenComponent): WaterfallPoint[] {
    const data = chartData(component), config = readWaterfallConfig(component.option), colors = record(config.colors), category = data.channel('x', 0), metric = data.channel('y', 1), totalLabel = config.totalLabel || '总计';
    const palette = Array.isArray(colors.auxiliary) && colors.auxiliary.length ? colors.auxiliary : Array.isArray(component.option.color) && component.option.color.length ? component.option.color : readWaterfallColors(component.option).auxiliary as unknown[];
    let cumulative: number | null = 0;
    const points: WaterfallPoint[] = [];
    data.rows.forEach((row, dataIndex) => {
        const name = data.value(row, category); if (name === totalLabel || name === '总计') return;
        const value = numberOf(data.value(row, metric)), start = cumulative;
        cumulative = value === null || start === null ? null : start + value;
        points.push({ name, value, start, end: cumulative, total: false, row, dataIndex, color: config.useCustomColors ? (value !== null && value < 0 ? colors.negative || '#ff6b6b' : colors.positive || '#36d399') : palette[points.length % palette.length] });
    });
    if (config.showTotal !== false && points.length) {
        const total: WaterfallPoint = { name: totalLabel, value: cumulative, start: 0, end: cumulative, total: true, dataIndex: -1, color: colors.total || '#1890ff' };
        if (config.totalPosition === 'start') points.unshift(total); else points.push(total);
    }
    return points;
}

export function waterfall(component: ScreenComponent, option: DataRecord): DataRecord {
    const painted = paintWaterfall(option), points = waterfallPoints(component), config = readWaterfallConfig(painted), template = list(painted.series).find(item => item.name === '变化值') || list(painted.series)[1] || createWaterfallSeries(), label = record(template.label);
    const labelText = (point: WaterfallPoint, index: number) => {
        if (point.value === null) return '—';
        if (point.value === 0) return '';
        if (point.total) return String(point.value);
        if (typeof label.formatter === 'function') {
            const color = normalizeChartColors(point.color);
            return String(label.formatter({ componentType: 'series', seriesType: 'bar', name: display(point.name), seriesName: display(point.name), seriesIndex: index + 1, dataIndex: index, value: point.value, color,
                data: { value: point.value, cumulative: point.end, isTotal: undefined, itemStyle: { color } } }) ?? '');
        }
        return point.value > 0 ? '+' + point.value : String(point.value);
    };
    // 自定义矩形以两个累计端点绘制，跨越零线时仍保留真实增减量。
    const renderItem = (_params: unknown, api: { value: (index: number) => number; coord: (value: number[]) => number[]; size: (value: number[]) => number[]; style: () => DataRecord }) => {
        const index = api.value(0), from = api.coord([index, api.value(1)]), to = api.coord([index, api.value(2)]), width = Math.max(1, Math.min(Number(template.barWidth) || 15, api.size([1, 0])[0] * .7));
        const point = points[index];
        return {
            type: 'rect', shape: { x: from[0] - width / 2, y: Math.min(from[1], to[1]), width, height: Math.max(1, Math.abs(from[1] - to[1])) },
            style: { fill: normalizeChartColors(point.color), stroke: record(template.itemStyle).borderColor, lineWidth: record(template.itemStyle).borderWidth ?? 0 },
            emphasis: { style: { fill: normalizeChartColors(record(config.colors).selected || '#1890ff') } },
            select: { style: { fill: normalizeChartColors(record(config.colors).selected || '#1890ff') } },
            textContent: label.show !== false ? { type: 'text', style: {
                ...label,
                text: labelText(point, index),
                fill: label.color || record(config.colors).text || '#bcd3eb', fontSize: label.fontSize ?? 12,
                stroke: label.textBorderColor, lineWidth: label.textBorderWidth,
                shadowColor: label.textShadowColor, shadowBlur: label.textShadowBlur, shadowOffsetX: label.textShadowOffsetX, shadowOffsetY: label.textShadowOffsetY
            } } : false,
            textConfig: { position: label.position || 'top', distance: label.distance ?? 5 }
        };
    };
    const series: DataRecord[] = points.map((point, index) => ({ ...template, type: 'custom', clip: template.clip ?? true, name: display(point.name), renderItem, encode: { x: 0, y: [1, 2], tooltip: [] },
        data: point.start === null || point.end === null ? [] : [{ ...point, rawName: point.name, valueDelta: point.value, value: [index, point.start, point.end], itemStyle: { ...record(template.itemStyle), color: point.color } }],
        label: { ...label, formatter: () => labelText(point, index) },
        emphasis: { ...record(template.emphasis), itemStyle: { ...record(record(template.emphasis).itemStyle), color: record(config.colors).selected || '#1890ff' } } }));
    if (config.showConnector === true) series.push({ name: '连接值', type: 'custom', clip: true, silent: true, tooltip: { show: false },
        data: points.flatMap((point, index) => !point.total && points[index + 1] && !points[index + 1].total && point.end !== null ? [[index, point.end]] : []),
        renderItem: (_params: unknown, api: { value: (index: number) => number; coord: (value: number[]) => number[] }) => { const from = api.coord([api.value(0), api.value(1)]), to = api.coord([api.value(0) + 1, api.value(1)]); return { type: 'line', shape: { x1: from[0], y1: from[1], x2: to[0], y2: to[1] }, style: { stroke: normalizeChartColors(record(config.colors).line || '#666'), lineDash: [4, 3] } }; } });
    return { ...painted, dataset: undefined, xAxis: { ...list(painted.xAxis)[0], type: 'category', data: points.map(point => display(point.name)) }, series,
        legend: { ...record(painted.legend), selectedMode: false, data: points.filter(point => !point.total).map(point => display(point.name)) },
        tooltip: { ...record(painted.tooltip), formatter: (input: unknown) => { const point = points[Number((Array.isArray(input) ? record(input[0]) : record(input)).dataIndex ?? 0)] || points[Number(record(record(Array.isArray(input) ? input[0] : input).data).dataIndex)];
            const value = record(record(Array.isArray(input) ? input[0] : input).data), index = Array.isArray(value.value) ? Number(value.value[0]) : -1, actual = points[index] || point;
            return actual ? escapeHtml(actual.name) + '<br/>' + (actual.total ? '总计: ' : '变化值: ') + escapeHtml(actual.value) + (actual.total ? '' : '<br/>累积值: ' + escapeHtml(actual.end)) : ''; } } };
}
