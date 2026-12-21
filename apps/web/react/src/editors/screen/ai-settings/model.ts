import { readPath, writePath, type DataRecord, type PropertyPath } from '@w3d/screen-core';

export type SettingValue = string | number | boolean;
export interface SettingField {
    label: string;
    kind: 'text' | 'boolean' | 'number' | 'color' | 'choice';
    current: unknown;
    choices?: string[];
    write(draft: DataRecord, value: SettingValue): void;
}

export interface SettingChange { label: string; value: SettingValue }
export interface DraftChange { path: PropertyPath; before: unknown; after: unknown }
const equal = (a: unknown, b: unknown) => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);
const object = (value: unknown): value is DataRecord => Boolean(value && typeof value === 'object' && !Array.isArray(value));

export function draftChanges(before: unknown, after: unknown, path: PropertyPath = []): DraftChange[] {
    if (equal(before, after)) return [];
    if (object(before) && object(after)) {
        return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(key => draftChanges(before[key], after[key], [...path, key]));
    }
    return [{ path, before, after }];
}

export function applyDraftChanges(current: DataRecord, changes: DraftChange[], undo = false): DataRecord {
    const base = undo ? 'after' : 'before', next = undo ? 'before' : 'after';
    if (changes.some(change => !equal(readPath(current, change.path), change[base]))) throw Error('这些字段已被修改，请重新生成建议或保留最新值。');
    const draft = structuredClone(current);
    for (const change of changes) writePath(draft, change.path, structuredClone(change[next]));
    return draft;
}

export function pathField(state: DataRecord, path: PropertyPath, label: string, kind: SettingField['kind'],
    rules: { options?: { label: string; value: string }[]; min?: number; max?: number; fallback?: SettingValue } = {}): SettingField {
    const value = readPath(state, path) ?? rules.fallback;
    return {
        label, kind, current: rules.options?.find(option => option.value === value)?.label ?? value,
        choices: rules.options?.map(option => option.label),
        write(draft, next) {
            if (kind === 'number' && (typeof next !== 'number' || next < (rules.min ?? -Infinity) || next > (rules.max ?? Infinity))) throw Error(label + '超出允许范围');
            if (kind === 'color' && (typeof next !== 'string' || !CSS.supports('color', next) || /var\s*\(/i.test(next))) throw Error(label + '需要一个有效颜色');
            const resolved = rules.options?.find(option => option.label === next);
            if (rules.options && !resolved) throw Error(label + '没有匹配的选项');
            writePath(draft, path, resolved?.value ?? next);
        },
    };
}
