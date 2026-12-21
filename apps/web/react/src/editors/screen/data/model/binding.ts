import { analysisNumeric, findComponent, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { mappedDimensionValue } from './field-settings/model';
import { radarMax } from '../../charts/families/radar';
import { primaryColor } from '../../charts/themes/model';
import { datasetRows } from '../rows';
import { isCanonicalModelDataset, markCanonicalModelDataset, modelFieldName } from './field-names';
import { cartesianModelRows } from './cartesian';
import { markChartRowOrigin } from './chart-origin';
import { legendWithData } from '../../runtime/echarts/legend';
import { visualDataMapping } from '../access/fixed';

const list = (value: unknown): DataRecord[] => (Array.isArray(value) ? value : value ? [value] : []).map(record);
const fields = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item));
const field = (value: unknown) => typeof value === 'string' ? value : String(record(value).field || '');
const keyOf = (value: unknown) => JSON.stringify([typeof value, value]);
const labelOf = (value: unknown) => value === null || value === undefined ? '未分类' : String(value);
const factors: Record<string, number> = { hundred: 1e2, thousand: 1e3, wan: 1e4, million: 1e6, ten_million: 1e7, hundred_million: 1e8 };

export function modelChannels(config: DataRecord, horizontal = false) {
    const mapping = record(config.encodeMapping);
    if (Object.values(mapping).some(value => fields(value).length)) return mapping;
    const legacy = record(config.fieldMapping), dimensions = (Array.isArray(legacy.dimensions) ? legacy.dimensions : []).map(field).filter(Boolean), metrics = (Array.isArray(legacy.metrics) ? legacy.metrics : []).map(field).filter(Boolean);
    return { [horizontal ? 'y' : 'x']: dimensions[0], [horizontal ? 'x' : 'y']: metrics, itemName: dimensions[0], name: dimensions[0], value: metrics[0], seriesName: field(legacy.series) };
}
function metricsOf(config: DataRecord) {
    return new Map((Array.isArray(record(config.fieldMapping).metrics) ? record(config.fieldMapping).metrics as unknown[] : []).map(value => [field(value), record(record(value).aggregation)]));
}

// 数据集只在运行时复制并缩放；单位是显示后缀，不参与数值换算。
export function prepareModelDataset(dataset: unknown, config: DataRecord): unknown {
    const source = record(dataset).source;
    if (!Array.isArray(source)) return dataset;
    const metrics = metricsOf(config), dimensions = list(record(config.fieldMapping).dimensions), series = record(record(config.fieldMapping).series);
    if (series.field && !dimensions.some(item => item.field === series.field)) dimensions.push(series);
    const shape = datasetRows(dataset, true), aliases = record(config.fieldAliasMap);
    const prepared = { ...record(dataset), source: source.map((value, index) => {
        if (!value || typeof value !== 'object' || index < shape.headerCount) return value;
        const row = Array.isArray(value) ? [...value] : { ...record(value) };
        const key = (name: string) => modelFieldName(dataset, name, String(aliases[name] || name), field => Array.isArray(row) ? shape.dimensions.includes(field) : Object.hasOwn(row, field));
        const get = (name: string) => Array.isArray(row) ? row[shape.dimensions.indexOf(key(name))] : row[key(name)];
        const set = (name: string, next: unknown) => { if (Array.isArray(row)) { const index = shape.dimensions.indexOf(key(name)); if (index >= 0) row[index] = next; } else row[key(name)] = next; };
        for (const dimension of dimensions) {
            const name = field(dimension), original = get(name);
            if (original !== undefined) set(name, mappedDimensionValue(original, dimension));
        }
        for (const [name, metric] of metrics) {
            const divisor = factors[String(metric.format)] || 1, multiplier = metric.format === 'percent' ? 100 : 1;
            if (divisor === 1 && multiplier === 1) continue;
            const numeric = analysisNumeric(get(name)); if (numeric !== null) set(name, numeric * multiplier / divisor);
        }
        return row;
    }) };
    return isCanonicalModelDataset(dataset) ? markCanonicalModelDataset(prepared) : prepared;
}

export function applyModelChartBindings(component: ScreenComponent, option: DataRecord): DataRecord {
    const config = visualDataMapping(component.request);
    if (!config) return option;
    const runtimeDataset = record(option.dataset);
    const dataset = Array.isArray(runtimeDataset.source) ? runtimeDataset : record(component.option.dataset), shape = datasetRows(dataset, true), rows = shape.rows;
    const original = list(component.option.series), existing = list(option.series), first = existing[0] || {}, kind = component.key || component.chartConfig?.key;
    // 热力图已由专用转换生成矩阵，通用坐标轴绑定会删除矩阵数据。
    if (kind === 'Heatmap') return option;
    const horizontal = record(list(option.xAxis)[0]).type === 'value' && record(list(option.yAxis)[0]).type === 'category';
    const channels = modelChannels(config, horizontal), metrics = metricsOf(config), aliases = record(config.fieldAliasMap);
    const alias = (name: string) => String(aliases[name] || name);
    const valueOf = (row: DataRecord, name: string) => row[modelFieldName(dataset, name, alias(name), key => Object.hasOwn(row, key))];
    const format = (value: unknown, name: string, withUnit = true) => {
        if (value === null || value === undefined || value === '') return '—';
        const metric = metrics.get(name) || {}, number = analysisNumeric(value), decimals = Number(metric.decimals), hasDecimals = metric.decimals !== undefined && Number.isInteger(decimals) && decimals >= 0 && decimals <= 20;
        const formatted = number !== null && hasDecimals ? number.toFixed(decimals) : String(value);
        const suffix = metric.format === 'percent' ? '%' : String(metric.unit || '');
        return formatted + (withUnit && suffix ? ' ' + suffix : '');
    };
    const clean = (index: number, fallbackIndex = 0) => {
        const result = { ...(existing[index] || existing[fallbackIndex] || first) };
        for (const name of ['data', 'encode', 'datasetIndex', 'datasetId', 'name']) delete result[name];
        if (!existing[index]) delete result.id;
        return result;
    };
    const valueField = fields(channels.value)[0], nameField = fields(channels.itemName ?? channels.name ?? channels.x)[0];
    if (['PieCommon', 'Funnel', 'TreeMap'].includes(String(kind)) && valueField) {
        const items = rows.map(row => ({ ...row, name: nameField ? labelOf(valueOf(row, nameField)) : alias(valueField), value: analysisNumeric(valueOf(row, valueField)) }));
        option.series = [{ ...clean(0), name: alias(valueField), data: items }];
        option.legend = legendWithData(option.legend, items.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series: option.series });
        delete option.dataset;
    } else if (kind === 'Radar') {
        const axisField = fields(channels.x)[0], metricFields = fields(channels.y);
        if (!axisField || !metricFields.length) return option;
        const indicators = metricFields.map(field => {
            let maximum = 0, minimum = 0;
            for (const row of rows) {
                const value = analysisNumeric(valueOf(row, field));
                if (value !== null) { maximum = Math.max(maximum, value); minimum = Math.min(minimum, value); }
            }
            const name = alias(field), previous = list(record(component.option.radar).indicator).find(item => item.name === name);
            return { name, min: minimum, max: radarMax((maximum || 100) * 1.2), ...previous };
        });
        const colors = record(record(component.option.mixed25D).colors).auxiliary;
        const data = rows.map((row, index) => {
            const item = { name: labelOf(valueOf(row, axisField)), value: metricFields.map(name => analysisNumeric(valueOf(row, name))) };
            if (!Array.isArray(colors) || !colors.length) return item;
            const color = primaryColor(record(first.itemStyle).color || colors[index % colors.length], '#1890ff');
            return { ...item, itemStyle: { color }, lineStyle: { color }, areaStyle: { color, opacity: record(first.areaStyle).opacity ?? .1 } };
        });
        option.radar = { ...record(option.radar), indicator: indicators };
        option.series = [{ ...clean(0), type: 'radar', data }];
        option.legend = legendWithData(option.legend, data.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series: option.series }); delete option.dataset;
    } else if (kind === 'Dial' && valueField) {
        const series = list(option.series);
        if (series[0]) {
            const detail = record(series[0].detail), template = detail.formatter;
            // 旧仪表盘使用默认百分号模板时，绑定数据继续沿用来源的格式和单位。
            const custom = typeof template === 'string' && template !== '{value}%' ? template : undefined;
            series[0].detail = { ...detail, formatter: (value: unknown) => custom === undefined
                ? format(value, valueField) : custom.replaceAll('{value}', () => format(value, valueField, false)) };
        }
        option.series = series;
    } else {
        const x = fields(channels.x), y = fields(channels.y);
        if (!x.length || !y.length) return option;
        const projectedRows = cartesianModelRows(dataset, shape, channels, aliases), boundRows = projectedRows.rows;
        const boundField = (field: string) => projectedRows.names.get(field) || field;
        if (projectedRows.origin) markChartRowOrigin(option, projectedRows.origin);
        const key = component.key || component.chartConfig?.key, metadata = component.chartConfig?.visualChannels ?? (key ? findComponent(key)?.metadata.visualChannels : undefined);
        const multiple = list(metadata).find(channel => channel.multiple && fields(channels[String(channel.key)]).length);
        const metricKey = multiple ? String(multiple.key) : horizontal ? 'x' : 'y', metricFields = fields(channels[metricKey]);
        const categoryField = fields(channels[horizontal ? 'y' : 'x'])[0], groupField = fields(channels.seriesName)[0], groups = new Map<string, { value: unknown; rows: DataRecord[] }>();
        if (groupField) for (const row of boundRows) {
            const value = row[boundField(groupField)], key = keyOf(value);
            if (!groups.has(key)) groups.set(key, { value, rows: [] });
            groups.get(key)!.rows.push(row);
        }
        const projected = { ...(Array.isArray((dataset.source as unknown[] | undefined)?.[0]) ? { sourceHeader: false } : {}), ...(projectedRows.dimensions ? { dimensions: projectedRows.dimensions } : {}) };
        const datasets: DataRecord[] = [{ ...dataset, ...projected, source: boundRows }], categoryValues = [...new Map(boundRows.map(row => [keyOf(row[boundField(categoryField)]), row[boundField(categoryField)]])).values()];
        const groupList = groupField ? [...groups.values()] : [{ value: undefined, rows: boundRows }], labelCounts = new Map<string, number>();
        for (const group of groupList) labelCounts.set(labelOf(group.value), (labelCounts.get(labelOf(group.value)) || 0) + 1);
        const series: DataRecord[] = [], axisMetrics = new Map<number, string[]>();
        const axis = metricKey === 'x' ? 'xAxis' : 'yAxis', axisIndexKey = metricKey === 'x' ? 'xAxisIndex' : 'yAxisIndex';
        for (const group of groupList) {
            let datasetIndex = 0;
            if (groupField) {
                const grouped: DataRecord[] = [];
                for (const category of categoryValues) {
                    const matches = group.rows.filter(row => keyOf(row[boundField(categoryField)]) === keyOf(category));
                    // 缺失组合保持 null，不能把没有观测值的分组画成 0。
                    grouped.push(...(matches.length ? matches : [{ [boundField(categoryField)]: category, [boundField(groupField)]: group.value, ...Object.fromEntries(metricFields.map(name => [boundField(name), null])) }]));
                }
                datasetIndex = datasets.length; datasets.push({ ...dataset, ...projected, source: grouped });
            }
            for (const [metricIndex, metric] of metricFields.entries()) {
                const groupLabel = labelOf(group.value) + ((labelCounts.get(labelOf(group.value)) || 0) > 1 ? ' [' + typeof group.value + ']' : '');
                const name = groupField ? groupLabel + (metricFields.length > 1 ? ' · ' + alias(metric) : '') : alias(metric), style = clean(series.length, groupField ? metricIndex : 0);
                const axisIndex = Number(style[axisIndexKey] ?? 0), assigned = axisMetrics.get(axisIndex) || [];
                assigned.push(metric); axisMetrics.set(axisIndex, assigned);
                const baseEncode = Object.fromEntries(Object.entries(channels).filter(([key, value]) => key !== 'seriesName' && fields(value).length).map(([key, value]) => [key, Array.isArray(value) ? fields(value).map(boundField) : boundField(String(value))]));
                series.push({ ...style, type: style.type || original[series.length]?.type || original[0]?.type || 'bar', name, datasetIndex,
                    encode: { ...baseEncode, [metricKey]: boundField(metric) }, label: { ...record(style.label), formatter: (input: unknown) => {
                        const point = record(input), value = point.value, dimensions = projectedRows.dimensions ?? (Array.isArray(dataset.dimensions) ? dataset.dimensions : []), index = dimensions.findIndex(dimension => (typeof dimension === 'string' ? dimension : record(dimension).name ?? record(dimension).key) === boundField(metric));
                        return format(Array.isArray(value) ? value[index] : record(value)[boundField(metric)], metric);
                    } } });
            }
        }
        option.dataset = groupField ? datasets : datasets[0]; option.series = series;
        option.legend = legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series });
        const axes = list(option[axis]);
        axes.forEach((item, index) => {
            const assigned = axisMetrics.get(index) || [], settings = assigned.map(name => metrics.get(name) || {});
            if (assigned.length && settings.every(setting => setting.format === settings[0].format && setting.unit === settings[0].unit && setting.decimals === settings[0].decimals))
                item.axisLabel = { ...record(item.axisLabel), formatter: (value: unknown) => format(value, assigned[0]) };
        });
        if (axes.length) option[axis] = Array.isArray(option[axis]) ? axes : axes[0];
    }
    return option;
}
