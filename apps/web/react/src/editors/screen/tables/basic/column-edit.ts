import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { resolvePondRequest, sourceMode } from '../../data/request';
import { isPausedTableSample } from '../../data/source-state';
import { tableData } from '../model';
import { basicStaticColumns } from './static-columns';
import type { EditSnapshot } from './GuardedInput';

export interface EditableColumn extends DataRecord {
    key: string; title: string; width: unknown; fixed: unknown; resizable: unknown; type: unknown; local: boolean; current: boolean;
}
interface Preview { component: ScreenComponent; available: boolean; remote: boolean }
export type ColumnSetting = 'title' | 'width' | 'fixed' | 'resizable' | 'layout' | 'presentation' | 'sort' | 'sortIcon' | 'sortMigration' | 'filter' | 'rowSpan' | 'migrated' | 'rowRule';

export function basicColumnView(component: ScreenComponent, global: unknown, preview: Preview) {
    const request = record(component.request);
    let leaf = request;
    try { leaf = resolvePondRequest(request, record(global)); } catch { /* 公共接口不可用时不推测模型字段。 */ }
    const modelSource = sourceMode(leaf) === 3 && !isPausedTableSample(component);
    const local = basicStaticColumns(component.option.dataset, modelSource), aliases = record(record(leaf.dataModelConfig).fieldAliasMap);
    const projectedRequest = sourceMode(leaf) === 3 ? { ...request, requestDataType: 3, dataModelConfig: leaf.dataModelConfig } : request;
    const available = preview.available;
    const displayed = tableData({ ...preview.component, request: projectedRequest, option: { ...preview.component.option, dataset: available ? preview.component.option.dataset : undefined } });
    const columns = new Map<string, EditableColumn>();
    displayed.columns.forEach((column, index) => {
        const meta = displayed.dimensionMetadata[index];
        columns.set(column.key, { key: column.key, title: column.title, width: meta.width, fixed: meta.fixed, resizable: meta.resizable, type: meta.type, local: false, current: available });
    });
    local.forEach(column => {
        const shown = columns.get(column.key);
        columns.set(column.key, shown ? { ...shown, local: true } : { ...column, local: true, current: false });
    });
    [...new Set([...Object.keys(record(component.option.columnLayout)), ...Object.keys(record(component.option.columnTitles)), ...Object.keys(record(component.option.columnPresentation)), ...Object.keys(record(component.option.columnSort)), ...Object.keys(record(component.option.columnSortIcon)), ...Object.keys(record(component.option.columnMigratedSort)), ...Object.keys(record(component.option.columnFilter)), ...Object.keys(record(component.option.columnRowSpan)), ...Object.keys(record(component.option.columnMigratedRender))])].forEach(field => {
        if (!columns.has(field)) columns.set(field, { key: field, title: field, width: undefined, fixed: undefined, resizable: undefined, type: undefined, local: false, current: false });
    });
    return { columns, local, aliases, available, modelSource };
}

export function columnEditSnapshot(component: ScreenComponent, global: unknown, view: ReturnType<typeof basicColumnView>, key: string, field: ColumnSetting): EditSnapshot {
    const option = component.option, column = view.columns.get(key), titles = record(option.columnTitles), layouts = record(option.columnLayout), layout = record(layouts[key]), presentations = record(option.columnPresentation), sorts = record(option.columnSort), sortIcons = record(option.columnSortIcon), migratedSorts = record(option.columnMigratedSort), filters = record(option.columnFilter), rowSpans = record(option.columnRowSpan), migrated = record(option.columnMigratedRender);
    const setting = field === 'title' ? [Object.hasOwn(titles, key), titles[key]] : field === 'presentation' ? [Object.hasOwn(presentations, key), presentations[key]] : field === 'sort' ? [Object.hasOwn(sorts, key), sorts[key]] : field === 'sortIcon' ? [Object.hasOwn(sortIcons, key), sortIcons[key]] : field === 'sortMigration' ? [Object.hasOwn(migratedSorts, key), migratedSorts[key], Object.hasOwn(sorts, key), sorts[key]] : field === 'filter' ? [Object.hasOwn(filters, key), filters[key]] : field === 'rowSpan' ? [Object.hasOwn(rowSpans, key), rowSpans[key]] : field === 'migrated' ? [Object.hasOwn(migrated, key), migrated[key], Object.hasOwn(presentations, key), presentations[key]] : field === 'rowRule' ? [option.rowControl, option.rowExpansion] : field === 'layout' ? [Object.hasOwn(layouts, key), layouts[key]] : [Object.hasOwn(layout, field), layout[field]];
    return { available: Boolean(column), parts: [component.request, option.dataMode, option.tableSourcePaused, global, record(option.dataset).dimensions, view.modelSource, ...setting,
        column?.key, column?.title, column?.width, column?.fixed, column?.resizable, column?.type, column?.local, column?.current] };
}

export function rowExpansionEditSnapshot(component: ScreenComponent, global: unknown, view: ReturnType<typeof basicColumnView>): EditSnapshot {
    const option = component.option;
    return { available: true, parts: [component.request, option.dataMode, option.tableSourcePaused, global, record(option.dataset).dimensions, view.modelSource, view.available, option.rowExpansion,
        JSON.stringify([...view.columns.values()].map(item => [item.key, item.title, item.type, item.local, item.current]))] };
}

export function rowControlEditSnapshot(component: ScreenComponent, global: unknown, view: ReturnType<typeof basicColumnView>): EditSnapshot {
    const snapshot = rowExpansionEditSnapshot(component, global, view);
    return { ...snapshot, parts: [...snapshot.parts, component.option.rowControl] };
}

export function headerEditSnapshot(component: ScreenComponent, global: unknown): EditSnapshot {
    const option = component.option, dimensions = record(option.dataset).dimensions;
    return { available: Array.isArray(dimensions) && dimensions.length > 0,
        parts: [component.request, option.dataMode, option.tableSourcePaused, global, dimensions, option.columnTitles] };
}

export const missingEditSnapshot: EditSnapshot = { available: false, parts: [] };
export type OptionEdit = (update: (draft: DataRecord) => void) => boolean | void;
