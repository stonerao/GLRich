import { analysisNumeric, datasetRows, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';

export function wordCloudData(component: ScreenComponent) {
    const option = component.option, dataset = option.dataset, first = record(Array.isArray(option.series) ? option.series[0] : option.series), config = record(record(component.request).dataModelConfig), mapping = record(config.encodeMapping), aliases = record(config.fieldAliasMap);
    const source = Array.isArray(dataset) ? dataset : Array.isArray(record(dataset).source) ? record(dataset).source as unknown[] : !Object.hasOwn(option, 'dataset') && Array.isArray(first.data) ? first.data : [];
    const projected = datasetRows(Array.isArray(dataset) || Array.isArray(record(dataset).source) ? dataset : source, Number(record(component.request).requestDataType) === 3);
    const field = (row: DataRecord, value: unknown, fallback: string) => { const key = String(Array.isArray(value) ? value[0] || fallback : value || fallback), alias = String(aliases[key] || key), name = modelFieldName(dataset, key, alias, candidate => row[candidate] !== null && row[candidate] !== undefined); return row[name] ?? row[key]; };
    const words: DataRecord[] = []; let skipped = source.length - projected.headerCount - projected.rows.length;
    projected.rows.forEach((row, index) => {
        const rawName = field(row, mapping.itemName, 'name'), name = rawName === null || rawName === undefined ? '' : String(rawName), value = analysisNumeric(field(row, mapping.value, 'value'));
        if (!name.trim() || value === null || value <= 0) { skipped++; return; }
        words.push({ ...row, name, value, originalIndex: projected.sourceIndices[index], row: structuredClone(row) });
    });
    return { words, skipped };
}

export function applyWordCloudData(option: DataRecord, component: ScreenComponent, interactive: boolean, animated: boolean): DataRecord {
    const { words } = wordCloudData(component), series = Array.isArray(option.series) ? option.series : [option.series];
    const result: DataRecord = { ...option, series: series.map((item, index) => index === 0 ? { ...record(item), data: words, silent: !interactive, layoutAnimation: animated && record(item).layoutAnimation !== false } : item) };
    delete result.dataset;
    return result;
}
