import { datasetRows, record } from '@w3d/screen-core';

export function metricDatasetRows(dataset: unknown, modelSource: boolean) {
    const meta = record(dataset), dimensions = meta.dimensions, source = meta.source;
    let preserveFirst = modelSource;
    if (!modelSource && meta.sourceHeader == null && Array.isArray(dimensions) && dimensions.length && Array.isArray(source) && Array.isArray(source[0])) {
        const names = dimensions.map((item, index) => typeof item === 'string' ? item : String(record(item).name ?? record(item).key ?? index));
        // 已声明字段时保留不同名首行；不同名表头可显式设置 sourceHeader。
        preserveFirst = !names.every((name, index) => name && source[0][index] === name);
    }
    return datasetRows(dataset, preserveFirst);
}
