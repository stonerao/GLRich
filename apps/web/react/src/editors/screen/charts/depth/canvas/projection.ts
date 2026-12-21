import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { cloneRuntime } from '../../../runtime/scripts/clone';
import { chartData, namedValues, numberOf } from '../../standard/data';
import { readMixedSeriesStyle } from '../mixed/series/model';

export function canvasProjection(component: ScreenComponent, animate: boolean) {
    const runtime = cloneRuntime(component), data = chartData(component), aliases = record(record(record(component.request).dataModelConfig).fieldAliasMap), rowMeta = new WeakMap<object, { row: DataRecord; dataIndex: number }>();
    const metric = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((field): field is string => typeof field === 'string' && Boolean(field));
    const category = data.channel('x', 0), metrics = metric(data.channels.y), fields = [...new Set([category, ...(metrics.length ? metrics : data.dimensions.slice(1))])].filter(Boolean);
    const mixed = component.key === 'Mixed25D', series = mixed && Array.isArray(component.option.series) ? component.option.series.map(record) : [];
    const explicitFields = series.map(item => {
        const y = record(item.encode).y, value = Array.isArray(y) ? y[0] : y;
        return typeof value === 'number' ? data.dimensions[value] : typeof value === 'string' && value ? value : undefined;
    });
    const renderedFields = mixed ? Array.from({ length: Math.max(fields.length - 1, series.length) }, (_, index) => explicitFields[index] || fields[index + 1]).filter((field): field is string => Boolean(field)) : fields.slice(1);
    const projectedFields = [...new Set([...fields, ...explicitFields.filter((field): field is string => Boolean(field))])];
    let missing = 0;
    let rows: DataRecord[] = (component.key === 'Pie25D' ? namedValues(component).flatMap(value => {
        if (value.value === null || value.value < 0) { missing++; return []; }
        const row = { ...value.row, name: value.name, value: value.value }; rowMeta.set(row, { row: value.row, dataIndex: value.dataIndex }); return [row];
    }) : data.rows.map((original, index) => {
        const row = { ...original, ...Object.fromEntries(projectedFields.map(field => [field, data.value(original, field)])) }; rowMeta.set(row, { row: original, dataIndex: data.sourceIndices[index] });
        if (renderedFields.some(field => numberOf(row[field]) === null)) missing++;
        return row;
    }));
    if (component.key === 'Bar25D') {
        const bar = record(runtime.option.bar25D), limit = ({ top5: 5, top10: 10 } as Record<string, number>)[String(bar.topN)];
        if (limit) {
            const ranked = rows.map((row, index) => ({ row, index, value: numberOf(row[fields[1]]) ?? -Infinity }));
            rows = ranked.sort((a, b) => b.value - a.value || a.index - b.index).slice(0, limit).map(item => item.row);
        }
        if (Array.isArray(bar.dimensionStyles)) {
            const stored = bar.dimensionStyles;
            runtime.option.bar25D = { ...bar, dimensionStyles: fields.slice(1).map(field => stored[data.dimensions.slice(1).indexOf(field)]) };
        }
    }
    if (component.key === 'Area25D') {
        const area = record(runtime.option.area25D);
        if (Array.isArray(area.series)) {
            const stored = area.series;
            runtime.option.area25D = { ...area, series: fields.slice(1).map(field => stored[data.dimensions.slice(1).indexOf(field)]) };
        }
    }
    runtime.option.dataset = { ...record(runtime.option.dataset), dimensions: component.key === 'Pie25D' ? ['name', 'value'] : fields, source: rows };
    runtime.option._fieldAliasMap = { ...aliases, ...record(runtime.option._fieldAliasMap) };
    const config = record(record(component.request).dataModelConfig), mappedMetrics = record(config.fieldMapping).metrics;
    runtime.option._metricCfgMap = { ...Object.fromEntries((Array.isArray(mappedMetrics) ? mappedMetrics : []).map(value => { const item = record(value), field = String(item.field || ''); return [field, { alias: aliases[field] || field, ...record(item.aggregation) }]; })), ...record(runtime.option._metricCfgMap) };
    if (runtime.key === 'Mixed25D' && Array.isArray(runtime.option.series)) {
        runtime.option.series = runtime.option.series.map(value => {
            const series = record(value), encode = record(series.encode), y = encode.y;
            const field = (item: unknown) => typeof item === 'number' ? data.dimensions[item] : item;
            return { ...series, ...(y !== undefined ? { encode: { ...encode, y: Array.isArray(y) ? y.map(field) : field(y) } } : {}), seriesStyle: readMixedSeriesStyle(series.seriesStyle) };
        });
    }
    if (!animate && runtime.key === 'Mixed25D') {
        const mixed = record(runtime.option.mixed25D);
        runtime.option.mixed25D = { ...mixed, animation: 'none', particle: { ...record(mixed.particle), enabled: false } };
        if (Array.isArray(runtime.option.series)) runtime.option.series = runtime.option.series.map(value => { const series = record(value); return { ...series, seriesStyle: { ...record(series.seriesStyle), showParticle: false } }; });
    }
    if (!animate && runtime.key === 'Pie25D') runtime.option.pie25D = { ...record(runtime.option.pie25D), animation: 'none' };
    if (!animate && runtime.key === 'Bar25D') {
        const bar = record(runtime.option.bar25D);
        runtime.option.bar25D = { ...bar, animation: 'none', particle: { ...record(bar.particle), enabled: false }, dimensionStyles: Array.isArray(bar.dimensionStyles) ? bar.dimensionStyles.map(style => ({ ...record(style), showParticle: false })) : bar.dimensionStyles };
    }
    const emptySeries = runtime.key === 'Mixed25D' && Array.isArray(runtime.option.series) && runtime.option.series.length === 0;
    const valid = !emptySeries && (runtime.key === 'Pie25D' ? rows.some(row => numberOf(row.value) !== null && Number(row.value) > 0) : rows.some(row => renderedFields.some(field => numberOf(row[field]) !== null)));
    return { component: runtime, rowMeta, missing, valid, zeroTotal: runtime.key === 'Pie25D' && rows.length > 0 && !valid };
}
