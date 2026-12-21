import { record, type DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';

export type BasicColumnFilterMode = 'source' | 'exact' | 'contains' | 'disabled';
export const basicFieldFilter = Symbol('basic-field-filter');
type Scalar = string | number | boolean | null | undefined;

export function basicColumnFilterMode(value: unknown, key: string): BasicColumnFilterMode {
    const modes = record(value), mode = Object.hasOwn(modes, key) ? modes[key] : undefined;
    return mode === 'exact' || mode === 'contains' || mode === 'disabled' ? mode : 'source';
}

export function setBasicColumnFilterMode(option: DataRecord, key: string, mode: BasicColumnFilterMode) {
    const modes = { ...record(option.columnFilter) };
    if (mode === 'source') delete modes[key];
    else Object.defineProperty(modes, key, { value: mode, enumerable: true, configurable: true, writable: true });
    if (Object.keys(modes).length) option.columnFilter = modes; else delete option.columnFilter;
}

function scalar(value: unknown): value is Scalar {
    return value == null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value);
}

function scalarKey(value: Scalar): string {
    return JSON.stringify(value === undefined ? ['undefined'] : value === null ? ['null'] : [typeof value, value]);
}

function scalarLabel(value: Scalar) {
    if (value === undefined) return '（缺失）';
    if (value === null) return '（空值）';
    return value === '' ? '（空文本）' : String(value);
}

function options(rows: DataRecord[], key: string) {
    const values = new Map<string, Scalar>();
    for (const row of rows) {
        const value = legacyFieldValue(row, key);
        if (scalar(value)) values.set(scalarKey(value), value);
    }
    const labels = new Map<string, number>();
    for (const value of values.values()) { const label = scalarLabel(value); labels.set(label, (labels.get(label) || 0) + 1); }
    const types: Record<string, string> = { string: '文本', number: '数字', boolean: '布尔', undefined: '缺失', object: '空值' };
    return [...values].map(([value, item]) => {
        const label = scalarLabel(item);
        return { value, label: labels.get(label)! > 1 ? `${label}（${types[typeof item]}）` : label };
    });
}

export function matchesBasicFieldFilter(value: unknown, selected: string | number, mode: 'exact' | 'contains') {
    if (!scalar(value) || typeof selected !== 'string') return false;
    if (mode === 'exact') return scalarKey(value) === selected;
    let parsed: unknown;
    try { parsed = JSON.parse(selected); } catch { return false; }
    if (!Array.isArray(parsed) || !['string', 'number', 'boolean', 'null', 'undefined'].includes(parsed[0])) return false;
    if (parsed[0] === 'null' || parsed[0] === 'undefined') return scalarKey(value) === selected;
    const target = parsed[1];
    return target != null && typeof target === parsed[0] && value != null && String(value).includes(String(target));
}

export function basicColumnFilter(key: string, dimension: DataRecord, value: unknown, rows: DataRecord[]): DataRecord {
    const mode = basicColumnFilterMode(value, key);
    if (mode === 'source') return dimension;
    const { filter: _filter, filterOptions: _options, filterOptionValues: _values, filterOptionValue: _value,
        defaultFilterOptionValues: _defaultValues, defaultFilterOptionValue: _defaultValue, renderFilter: _icon,
        renderFilterIcon: _filterIcon, renderFilterMenu: _menu, ...rest } = dimension;
    if (mode === 'disabled') return { ...rest, filter: false };
    return { ...rest, [basicFieldFilter]: mode, filter: true, filterOptions: options(rows, key), filterMode: 'or', filterMultiple: true };
}
