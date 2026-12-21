import { record, type DataRecord } from '@w3d/screen-core';
import { basicColumnKey, basicLeafColumns } from './columns';
import { basicColumnPresentation } from './presentation';
import { basicRowExpansion } from './row-expansion';
import { basicColumnSortIconMode, basicColumnSortMode, isBasicColumnSortKnown } from './column-sort-mode';
import { basicColumnFilterMode } from './column-filter-mode';
import { basicColumnRowSpanMode } from './column-row-span';
import { basicSavedLegacyRender, inferBasicLegacyRender, type BasicAutomaticRender } from './legacy-render-migration';
import { basicSavedLegacySort, inferBasicLegacySort, type BasicAutomaticSort } from './legacy-sort-migration';
import { inferBasicLegacyRowRule, isBasicRowControlContainer, readBasicRowRule, type BasicRowRule, type BasicRowRuleKind } from './row-rule';

const fields: [string, string][] = [
    ['title', '自定义表头'], ['render', '单元格自定义显示'], ['renderExpand', '展开内容'],
    ['renderFilter', '筛选图标'], ['renderFilterIcon', '筛选图标'], ['renderFilterMenu', '筛选内容'],
    ['renderSorter', '排序图标'], ['renderSorterIcon', '排序图标'], ['cellProps', '单元格属性与事件'],
    ['sorter', '排序比较'], ['filter', '筛选判断'], ['rowSpan', '合并行'], ['colSpan', '合并列'],
    ['expandable', '展开条件'], ['disabled', '行选择条件']
];

export interface BasicLegacyCallback {
    id: string;
    label: string;
    location: string;
    source: string;
    field: string | null;
    hook: string;
    serialized: boolean;
    replaced: boolean;
    automatic: boolean;
    automaticRender: BasicAutomaticRender | null;
    automaticSort: BasicAutomaticSort | null;
    automaticRowRule: BasicRowRule | null;
    rowRuleKind: BasicRowRuleKind | null;
    saved: boolean;
    unknownSaved: boolean;
}

export function basicLegacyCallbacks(dataset: unknown, presentations: unknown, expansion?: unknown, titles?: unknown, sorts?: unknown, filters?: unknown, rowSpans?: unknown, migrated?: unknown, rowControls?: unknown, sortIcons?: unknown, migratedSorts?: unknown): BasicLegacyCallback[] {
    const dimensions = record(dataset).dimensions, result: BasicLegacyCallback[] = [];
    let leafIndex = 0;
    const visit = (items: unknown[], path: number[]) => items.forEach((item, index) => {
        const column = record(item), children = column.children, location = [...path, index], group = Array.isArray(children) && children.length > 0;
        const key = group ? null : basicColumnKey(item, leafIndex++), title = typeof column.title === 'string' && column.title ? column.title : key || '分组列 ' + location.map(value => value + 1).join('.');
        const add = (hook: string, label: string, value: unknown) => {
            const serialized = hook !== 'title' && typeof value === 'string' && value.trim() !== '' && !(value === 'default' && ['sorter', 'sorter.compare', 'filter'].includes(hook));
            if (typeof value !== 'function' && !serialized) return;
            const overriddenTitle = key !== null && Object.hasOwn(record(titles), key) && typeof record(titles)[key] === 'string';
            const overriddenSort = key !== null && basicColumnSortMode(sorts, key) !== 'source';
            const overriddenSortIcon = key !== null && basicColumnSortIconMode(sortIcons, key) === 'default';
            const overriddenFilter = key !== null && basicColumnFilterMode(filters, key) !== 'source';
            const sortHook = ['sorter', 'sorter.compare'].includes(hook), renderSaved = hook === 'render' && key !== null && Boolean(basicSavedLegacyRender(migrated, key));
            const sortSaved = sortHook && key !== null && !overriddenSort && Boolean(basicSavedLegacySort(migratedSorts, key));
            const rowRuleKind: BasicRowRuleKind | null = hook === 'disabled' && column.type === 'selection' ? 'selection' : hook === 'expandable' && column.type === 'expand' ? 'expand' : null;
            const rowSaved = rowRuleKind !== null && Boolean(readBasicRowRule(rowControls, rowRuleKind));
            const unknownSaved = hook === 'render' && key !== null && Object.hasOwn(record(migrated), key) && !renderSaved || sortHook && key !== null && (!isBasicColumnSortKnown(sorts, key) || Object.hasOwn(record(migratedSorts), key) && !basicSavedLegacySort(migratedSorts, key)) || rowRuleKind !== null && (!isBasicRowControlContainer(rowControls) || Object.hasOwn(record(rowControls), rowRuleKind) && !rowSaved);
            const replaced = hook === 'render' && key !== null && (Boolean(basicColumnPresentation(presentations, key)) || renderSaved) || hook === 'renderExpand' && column.type === 'expand' && Boolean(basicRowExpansion(expansion)) || hook === 'title' && overriddenTitle || sortHook && (overriddenSort || sortSaved) || ['renderSorter', 'renderSorterIcon'].includes(hook) && overriddenSortIcon || ['filter', 'renderFilter', 'renderFilterIcon', 'renderFilterMenu'].includes(hook) && overriddenFilter || hook === 'rowSpan' && key !== null && basicColumnRowSpanMode(rowSpans, key) !== 'source' || rowSaved;
            const automaticRender = hook === 'render' && !group && !['selection', 'expand'].includes(String(column.type)) && !replaced && !unknownSaved ? inferBasicLegacyRender(value) : null;
            const automaticSort = sortHook && !group && !['selection', 'expand'].includes(String(column.type)) && !replaced && !unknownSaved ? inferBasicLegacySort(value) : null;
            const automaticRowRule = rowRuleKind && !group && !replaced && !unknownSaved ? inferBasicLegacyRowRule(value) : null;
            result.push({ id: location.join('.') + ':' + hook, label: title + ' · ' + label, location: '列 ' + location.map(value => value + 1).join('.') + ' · ' + hook, source: typeof value === 'function' ? Function.prototype.toString.call(value) : String(value), field: key, hook, serialized, replaced, automatic: Boolean(automaticRender || automaticSort || automaticRowRule), automaticRender, automaticSort, automaticRowRule, rowRuleKind, saved: renderSaved || sortSaved || rowSaved, unknownSaved });
        };
        for (const [hook, label] of fields) add(hook, label, column[hook]);
        add('sorter.compare', '排序比较', record(column.sorter).compare);
        if (Array.isArray(column.options)) column.options.forEach((option, index) => add(`options[${index}].onSelect`, `选择菜单 ${index + 1}`, record(option).onSelect));
        if (group) visit(children as unknown[], location);
    });
    if (Array.isArray(dimensions)) visit(dimensions, []);
    return result;
}

export function hasBasicDataFilter(component: DataRecord) {
    return typeof component.filter === 'string' && component.filter.trim() !== '';
}

export function duplicateBasicColumnKeys(dataset: unknown) {
    const dimensions = record(dataset).dimensions, counts = new Map<string, number>();
    if (Array.isArray(dimensions)) basicLeafColumns(dimensions).forEach((column, index) => {
        const key = basicColumnKey(column, index); counts.set(key, (counts.get(key) || 0) + 1);
    });
    return new Set([...counts].filter(([, count]) => count > 1).map(([key]) => key));
}
