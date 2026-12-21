import { analysisNumeric, modelFieldName, readComponentValue, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { syncLegacyLineSeries } from '../../charts/families/line';
import { syncRemoteBarSeries } from '../../charts/families/bar';
import { scatterDatasetSeries } from '../../charts/families/scatter';
import { radarMax } from '../../charts/families/radar';
import { primaryColor } from '../../charts/themes/model';
import { datasetHeaderCount, datasetRows } from '../../data/rows';
import { visualDataMapping } from '../../data/access/fixed';
import { scalarValue } from '../../charts/standard/data';
import { gradientSeriesLineColor, gradientSeriesPalette } from '../../charts/families/gradient/colors';
import { legendWithData } from './legend';
export { gradientSeriesLineColor, gradientSeriesPalette } from '../../charts/families/gradient/colors';
const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const list = (value: unknown): DataRecord[] => (Array.isArray(value) ? value : value ? [value] : []).map(record);

export function applyGradientSeries(component: ScreenComponent, option: DataRecord, palette: unknown[] = []) {
    const colors = gradientSeriesPalette(option, palette), configured = list(component.option.series).length;
    const modelSource = Number(record(component.request).requestDataType) === 3;
    list(option.series).forEach((item, index) => {
        // 模型扩展的系列可复用样式模板，但不继承已有系列的独立颜色。
        if (modelSource && index >= configured) delete item.customLineColor;
        item.type = 'line'; const chosen = colors[index % colors.length] || '#1890ff';
        const lineColor = gradientSeriesLineColor(item, index, colors);
        item.lineStyle = { ...record(item.lineStyle), color: lineColor }; item.itemStyle = { ...record(item.itemStyle), color: lineColor };
        item.areaStyle = { ...record(item.areaStyle), opacity: record(item.areaStyle).opacity ?? .8, color: chosen };
    });
}

function scatterOptions(component: ScreenComponent, option: DataRecord, bubble: boolean) {
    const datasets = list(option.dataset), series = scatterDatasetSeries(component, option, bubble);
    for (const [index, item] of series.entries()) {
        const dataset = datasets[Number(item.datasetIndex ?? index)] || {}, source = Array.isArray(dataset.source) ? dataset.source : [];
        const dimensions = Array.isArray(dataset.dimensions) ? dataset.dimensions : [];
        const columns = Array.isArray(source[0]) ? source[0].length : dimensions.length;
        if (columns > dimensions.length) {
            if (!item.name) item.name = dimensions.length === 1 ? String(dimensions[0]) : (bubble ? '气泡-' : '散点-') + (index + 1);
            dataset.dimensions = Array.from({ length: columns }, (_, i) => ['x', 'y', 'size'][i] || 'value' + i);
        }
        if (!item.encode) item.encode = { x: 0, y: 1 };
        if (!bubble) continue;
        if (!item.name) item.name = '气泡-' + (index + 1);
        const sizeDimension = (dataset.dimensions as unknown[] | undefined)?.[2];
        const sizeField = typeof sizeDimension === 'string' ? sizeDimension : String(record(sizeDimension).name || 'size');
        const values = source.map(row => analysisNumeric(Array.isArray(row) ? row[2] : record(row)[sizeField])).filter((value): value is number => value !== null);
        let low = Infinity, high = -Infinity;
        for (const value of values) { low = Math.min(low, value); high = Math.max(high, value); }
        const range = record(item.bubbleSizeRange), min = Number(range.min ?? 10), max = Number(range.max ?? 100), fallback = typeof item.symbolSize === 'number' ? item.symbolSize : min;
        item.symbolSize = (data: unknown) => {
            const value = analysisNumeric(Array.isArray(data) ? data[2] : record(data)[sizeField]);
            return value === null ? fallback : high > low ? min + (max - min) * Math.max(0, Math.min(1, (value - low) / (high - low))) : min;
        };
    }
    for (const key of ['xAxis', 'yAxis']) {
        const axes = list(option[key]), originals = list(component.option[key]);
        axes.forEach((axis, index) => { axis.type = originals[index]?.type || 'value'; });
    }
    if (bubble && record(option.legend).show !== false && (!Array.isArray(record(option.legend).data) || !(record(option.legend).data as unknown[]).length)) option.legend = legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series });
    const tooltip = record(option.tooltip);
    if (!tooltip.formatter) tooltip.formatter = (params: unknown) => {
        const point = record(params), value = point.value;
        const values = Array.isArray(value) ? value : Object.values(record(value));
        return html(point.seriesName || point.name) + '<br>' + values.map((item, index) => (bubble ? ['X: ', 'Y: ', '大小: '][index] || '' : '') + html(item)).join(bubble ? '<br>' : ' ');
    };
    option.tooltip = tooltip; option.series = series;
}

export function applyChartFamily(component: ScreenComponent, option: DataRecord, palette: unknown[] = []) {
    syncLegacyLineSeries(component, option);
    syncRemoteBarSeries(component, option);
    const key = component.key || component.chartConfig?.key, series = list(option.series), dataset = record(option.dataset);
    if (key === 'PieCommon' && series[0]) {
        for (const item of series) item.type = 'pie';
        delete series[0].encode; delete series[0].barWidth;
        if (series[0].radius === undefined || series[0].radius === null || series[0].radius === '') series[0].radius = option.type === undefined || option.type === 'ring' ? ['40%', '65%'] : '70%';
        if (!series[0].center) series[0].center = ['50%', '60%'];
    }
    if (key === 'Radar') {
        const indicators = Array.isArray(dataset.radarIndicator) ? dataset.radarIndicator : [];
        option.radar = { ...record(option.radar), indicator: indicators.map(item => {
            const value = record(item);
            return { ...value, max: radarMax(Number(value.max || 100)) };
        }) };
        const ownPalette = record(record(option.mixed25D).colors).auxiliary;
        const colors = Array.isArray(ownPalette) && ownPalette.length ? ownPalette : palette;
        if (series[0]) series[0].data = (Array.isArray(dataset.seriesData) ? dataset.seriesData : []).map((item, index) => {
            const color = primaryColor(record(series[0].itemStyle).color || colors[index % colors.length], '#1890ff');
            return { ...record(item), indicator: indicators, itemStyle: { ...record(record(item).itemStyle), color },
                lineStyle: { ...record(record(item).lineStyle), color }, areaStyle: { ...record(record(item).areaStyle), color, opacity: record(record(item).areaStyle).opacity ?? record(series[0].areaStyle).opacity ?? .1 } };
        });
        option.legend = legendWithData(option.legend, (Array.isArray(dataset.seriesData) ? dataset.seriesData : []).map(item => record(item).name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series });
        const tooltip = record(option.tooltip);
        if (!tooltip.formatter) tooltip.formatter = (params: unknown) => {
            const value = record(params), values = Array.isArray(value.value) ? value.value : [];
            return html(value.name) + '<br>' + indicators.map((item, index) => html(typeof item === 'string' ? item : record(item).name) + ': ' + html(values[index] ?? '—')).join('<br>');
        };
        option.tooltip = tooltip; delete option.dataset;
    }
    if (key === 'Dial') {
        const request = record(component.request), mapped = record(request.dataModelConfig).encodeMapping;
        const fixed = Number(request.requestDataType) === 4 && visualDataMapping(request);
        let value = fixed ? scalarValue(component) : readComponentValue(component, 'value');
        const source = Array.isArray(component.option.dataset) ? component.option.dataset : record(component.option.dataset).source;
        if (!fixed && record(mapped).value && Array.isArray(source) && Array.isArray(source[0])) {
            const mapping = record(mapped).value, field = String(Array.isArray(mapping) ? mapping[0] : mapping);
            const row = datasetRows(component.option.dataset, Number(record(component.request).requestDataType) === 3).rows[0] || {};
            const alias = String(record(record(record(component.request).dataModelConfig).fieldAliasMap)[field] ?? field);
            value = row[modelFieldName(component.option.dataset, field, alias, name => Object.hasOwn(row, name))];
        }
        if (!record(mapped).value && value !== null && typeof value !== 'number' && analysisNumeric(value) === null) {
            const first = (Array.isArray(option.dataset) ? option.dataset : Array.isArray(dataset.source) ? dataset.source : [])[0];
            value = (Array.isArray(first) ? first : Object.values(record(first))).find(item => analysisNumeric(item) !== null) ?? null;
        }
        if (series[0]) {
            const existing = Array.isArray(series[0].data) ? series[0].data : [], number = analysisNumeric(value);
            series[0].data = number === null ? [] : [{ ...record(existing[0]), value: number }];
        }
        delete option.dataset; delete option.xAxis; delete option.yAxis; delete option.grid;
    }
    if (key === 'TreeMap') {
        if (series[0]) series[0].data = Array.isArray(option.dataset) ? option.dataset : Array.isArray(dataset.source) ? dataset.source : [];
        delete option.dataset;
    }
    if (series.length) option.series = series;
    if (key === 'ScatterCommon' || key === 'BubbleCommon') scatterOptions(component, option, key === 'BubbleCommon');
    if (['PieCommon', 'Radar', 'Funnel', 'TreeMap', 'Dial'].includes(String(key)) && !record(component.option.tooltip).trigger) option.tooltip = { ...record(option.tooltip), trigger: 'item' };
    return option;
}

export function pieDataCount(option: DataRecord) {
    const series = list(option.series);
    if (Array.isArray(series[0]?.data)) return series[0].data.length;
    const dataset = list(option.dataset)[0] || {}, rows = Array.isArray(dataset.source) ? dataset.source : [];
    return rows.length - datasetHeaderCount(dataset);
}
