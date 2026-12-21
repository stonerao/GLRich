import { datasetRows, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { isPausedTableSample } from '../../data/source-state';

export const cardIsModel = (component: ScreenComponent) => Number(record(component.request).requestDataType) === 3 && !isPausedTableSample(component);
export const cardDataset = (dataset: unknown, component: ScreenComponent) => datasetRows(dataset, cardIsModel(component));
export const cardRows = (dataset: unknown, component: ScreenComponent) => cardDataset(dataset, component).rows;
export const cardAliases = (component: ScreenComponent) => isPausedTableSample(component) ? {} : record(record(record(component.request).dataModelConfig).fieldAliasMap);

export function cardField(row: DataRecord, field: string, aliases: DataRecord, dataset: unknown, modelSource: boolean) {
    const alias = aliases[field];
    const mapped = typeof alias === 'string' ? alias : field;
    const key = modelSource ? modelFieldName(dataset, field, mapped, name => Object.hasOwn(row, name)) : Object.hasOwn(row, field) ? field : mapped;
    return row[key];
}
