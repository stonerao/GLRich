import { record } from '@w3d/screen-core';
import { datasetRows, isDatasetCollection } from '../../data/rows';

export function hasIndependentSeriesSource(value: unknown) {
    const series = record(value);
    return series.encode !== undefined || series.datasetId !== undefined || series.datasetIndex !== undefined || series.data !== undefined;
}

export function automaticDatasetDimensions(value: unknown, infer: boolean): unknown[] | undefined {
    if (isDatasetCollection(value)) return undefined;
    const dataset = record(value);
    if (dataset.transform !== undefined || dataset.fromDatasetIndex !== undefined || dataset.fromDatasetId !== undefined) return undefined;
    if (Array.isArray(dataset.dimensions)) return dataset.dimensions;
    return infer && Array.isArray(dataset.source) ? datasetRows(dataset).dimensions : undefined;
}
