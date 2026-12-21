import { analysisRows, record, type DataRecord } from '@w3d/screen-core';
import { queryOptionKey, queryOptionLabel, type QueryValue } from '../charts/analysis/query/filterOptions';
import { radioDataset } from './radio-data';

export interface ControlChoice { value: QueryValue; label: string; path?: string; node?: DataRecord; depth?: number; parent?: string; branch?: boolean; treeOption?: DataRecord }
export const choiceKey = queryOptionKey;
export const choiceLabel = queryOptionLabel;
export function toggleChoice(values: QueryValue[], value: QueryValue, selected: boolean) {
    const key = choiceKey(value);
    return selected ? values.filter(candidate => choiceKey(candidate) !== key) : [...values, value];
}
export function controlChoices(dataset: unknown): ControlChoice[] {
    return analysisRows(dataset).map(item => {
        const row = record(item), keys = Object.keys(row), value = row.value !== undefined ? row.value : row[keys[1] || keys[0]], label = row.label ?? row[keys[0]];
        if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new Error('候选值必须是文本、数字、布尔或 null');
        return { value: value as QueryValue, label: String(label ?? choiceLabel(value as QueryValue)), node: row };
    });
}
export function treeChoices(dataset: unknown, mapping: DataRecord, separator = ' / '): ControlChoice[] {
    const idKey = String(mapping.id || 'id'), labelKey = String(mapping.label || 'label'), parentKey = String(mapping.parentId || 'parentId');
    const nodes = new Map<string, { row: DataRecord; parent?: string }>(), source = analysisRows(dataset), nested = source[0]?.children !== undefined;
    function collect(rows: unknown[], parent?: string) {
        for (const raw of rows) {
            const row = record(raw), rawId = row[idKey] ?? row.id ?? row.key; if (rawId === null || rawId === undefined) throw new Error('树节点缺少标识字段：' + idKey);
            const id = String(rawId); if (nodes.has(id)) throw new Error('树节点标识重复：' + id);
            const declared = row[parentKey]; nodes.set(id, { row, parent: parent ?? (declared === null || declared === undefined || declared === '' ? undefined : String(declared)) });
            if (Array.isArray(row.children)) collect(row.children, id);
        }
    }
    collect(source);
    const result: ControlChoice[] = [], seen = new Set<string>(), childrenByParent = new Map<string, string[]>(), roots: string[] = [];
    for (const [id, item] of nodes) {
        if (item.parent && nodes.has(item.parent)) {
            const children = childrenByParent.get(item.parent);
            if (children) children.push(id); else childrenByParent.set(item.parent, [id]);
        } else roots.push(id);
    }
    function append(id: string, stack: Set<string>, ancestors: string[]): DataRecord {
        if (stack.has(id)) throw new Error('树节点存在循环引用：' + id);
        const item = nodes.get(id)!; stack.add(id); seen.add(id);
        const label = String(item.row[labelKey] ?? item.row.label ?? id), path = [...ancestors, label], children = childrenByParent.get(id) || [], treeOption: DataRecord = { key: id, label, ...(nested ? { path } : {}), raw: item.row };
        result.push({ value: id, label, path: path.join(separator), node: item.row, depth: ancestors.length, parent: item.parent, branch: children.length > 0, treeOption });
        if (children.length) treeOption.children = children.map(key => append(key, new Set(stack), path));
        return treeOption;
    }
    for (const id of roots) append(id, new Set(), []);
    if (seen.size !== nodes.size) throw new Error('树节点存在循环引用，无法确定根节点');
    return result;
}
export function selectionValues(value: unknown, selected?: boolean): QueryValue[] {
    return Array.isArray(value) ? value as QueryValue[] : value !== undefined && (selected === true || value !== null && value !== '') ? [value as QueryValue] : [];
}
export function radioModeValue(value: unknown, multiple: boolean): QueryValue | QueryValue[] {
    const values = selectionValues(value);
    return multiple ? values : values[0] ?? '';
}
export function setRadioMode(option: DataRecord, mode: string) {
    const multiple = mode === 'checkbox';
    option.selectMode = mode;
    option.defaultValue = radioModeValue(option.defaultValue, multiple);
    if (!Object.hasOwn(option, 'currentValue')) return;
    option.currentValue = radioModeValue(option.currentValue, multiple);
    const selected = selectionValues(option.currentValue), dataset = radioDataset(option.dataset, false), items = Array.isArray(dataset) ? dataset : [];
    option.selectedValue = multiple ? selected.join(',') : option.currentValue;
    option.selectedLabel = selected.map(value => {
        const item = items.find(row => choiceKey(record(row).value as QueryValue) === choiceKey(value));
        return String(record(item).label ?? value);
    }).join(',');
}
