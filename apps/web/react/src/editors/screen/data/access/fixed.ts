import { datasetRows, record, type DataRecord } from '@w3d/screen-core';

export function fixedAccessBinding(config: unknown): (DataRecord & { id: string }) | null {
    const binding = record(record(config).fixedBinding);
    return typeof binding.id === 'string' && binding.id ? { ...binding, id: binding.id } : null;
}

export function visualDataMapping(value: unknown) {
    const request = record(value), mode = Number(request.requestDataType);
    return mode === 3 ? record(request.dataModelConfig) : mode === 4 ? fixedAccessBinding(request.dataAccessConfig) : null;
}

export function fixedAccessDataset(dataset: unknown, binding: DataRecord) {
    const dimensions = Array.isArray(binding.fields) ? binding.fields.filter((field): field is string => typeof field === 'string') : [];
    const shape = Array.isArray(dataset) || Array.isArray(record(dataset).source) ? dataset : Object.keys(record(dataset)).length ? [dataset] : [];
    const source = datasetRows(shape, true).rows.map(row => Object.fromEntries(dimensions.map(name => [name, row[name] ?? null])));
    return { dimensions, source, sourceHeader: false };
}
