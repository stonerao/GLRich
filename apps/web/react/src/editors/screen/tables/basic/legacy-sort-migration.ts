import { record, type DataRecord } from '@w3d/screen-core';
import { legacyDirectField, parseBasicLegacyExpression } from './legacy-render-migration.ts';

export interface BasicAutomaticSort { kind: 'subtract'; field: string; reverse: boolean }

export function inferBasicLegacySort(value: unknown): BasicAutomaticSort | null {
    const parsed = parseBasicLegacyExpression(value);
    if (!parsed || parsed.parameters.length !== 2 || parsed.expression.type !== 'BinaryExpression' || parsed.expression.operator !== '-') return null;
    const [first, second] = parsed.parameters, leftFirst = legacyDirectField(parsed.expression.left, first), rightSecond = legacyDirectField(parsed.expression.right, second);
    if (leftFirst !== null && leftFirst === rightSecond) return { kind: 'subtract', field: leftFirst, reverse: false };
    const leftSecond = legacyDirectField(parsed.expression.left, second), rightFirst = legacyDirectField(parsed.expression.right, first);
    return leftSecond !== null && leftSecond === rightFirst ? { kind: 'subtract', field: leftSecond, reverse: true } : null;
}

export function basicSavedLegacySort(value: unknown, key: string): BasicAutomaticSort | null {
    const entries = record(value), rule = record(Object.hasOwn(entries, key) ? entries[key] : null);
    return rule.kind === 'subtract' && typeof rule.field === 'string' && typeof rule.reverse === 'boolean' && Object.keys(rule).every(name => ['kind', 'field', 'reverse'].includes(name))
        ? { kind: 'subtract', field: rule.field, reverse: rule.reverse } : null;
}

export function setBasicSavedLegacySort(option: DataRecord, key: string, rule: BasicAutomaticSort | null) {
    const entries = { ...record(option.columnMigratedSort) };
    if (rule) Object.defineProperty(entries, key, { value: { ...rule }, enumerable: true, configurable: true, writable: true });
    else delete entries[key];
    if (Object.keys(entries).length) option.columnMigratedSort = entries; else delete option.columnMigratedSort;
}

export function applyBasicLegacySort(dimension: DataRecord, key: string, saved: unknown): DataRecord {
    const entries = record(saved), sorter = dimension.sorter, source = sorter && typeof sorter === 'object' && !Array.isArray(sorter) ? record(sorter).compare : sorter;
    const rule = Object.hasOwn(entries, key) ? basicSavedLegacySort(entries, key) : typeof source === 'string' ? inferBasicLegacySort(source) : null;
    if (!rule) return dimension;
    const compare = (left: DataRecord, right: DataRecord) => rule.reverse
        ? (right[rule.field] as number) - (left[rule.field] as number)
        : (left[rule.field] as number) - (right[rule.field] as number);
    return { ...dimension, sorter: sorter && typeof sorter === 'object' && !Array.isArray(sorter) ? { ...sorter, compare } : compare };
}
