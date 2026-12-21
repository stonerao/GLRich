import { record, type DataRecord } from '@w3d/screen-core';
import { datasetRows } from '../rows';
import { isCanonicalModelDataset, modelFieldName } from './field-names';

const fields = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && Boolean(item));

export function cartesianModelRows(dataset: unknown, shape: ReturnType<typeof datasetRows>, channels: DataRecord, aliases: DataRecord) {
    const mapped = [...new Set(Object.values(channels).flatMap(fields))];
    const needsProjection = !isCanonicalModelDataset(dataset) && mapped.some(name => {
        const alias = String(aliases[name] || name);
        return alias !== name && (shape.dimensions.includes(alias) || shape.rows.some(row => Object.hasOwn(row, alias)));
    });
    if (!needsProjection) return { rows: shape.rows, names: new Map<string, string>(), dimensions: undefined, origin: undefined };

    const used = new Set(shape.dimensions);
    for (const row of shape.rows) for (const name of Object.keys(row)) used.add(name);
    const unique = (prefix: string) => {
        let name = prefix, index = 1;
        while (used.has(name)) name = prefix + index++;
        used.add(name); return name;
    };
    const origin = unique('__w3d_original_row'), names = new Map(mapped.map((field, index) => [field, unique('__w3d_field_' + index)]));
    const rows = shape.rows.map(row => ({ ...row, ...Object.fromEntries(mapped.map(field => {
        const alias = String(aliases[field] || field), key = modelFieldName(dataset, field, alias, name => Object.hasOwn(row, name));
        return [names.get(field)!, row[key]];
    })), [origin]: row }));
    const original = record(dataset).dimensions;
    const dimensions = [...(Array.isArray(original) && original.length ? original : shape.dimensions), ...mapped.map(field => ({ name: names.get(field), displayName: String(aliases[field] || field) }))];
    return { rows, names, dimensions, origin };
}
