import { record } from '@w3d/screen-core';
import type { LibraryItem } from './catalog';

export interface DeclaredField {
    label: string;
    reference: string;
    type: string;
    description: string;
    required?: boolean;
    writable?: boolean;
}
export interface DeclarationGroup { label: string; entries: (DeclaredField & { params: DeclaredField[] })[] }

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const groups = [['dataSchema', '数据字段'], ['visualChannels', '视觉通道'], ['events', '事件'], ['exposedProperties', '公开属性']] as const;

function field(value: unknown): DeclaredField | null {
    const entry = typeof value === 'string' ? { key: value } : record(value), reference = text(entry.path) || text(entry.key);
    const label = text(entry.label) || text(entry.name) || reference;
    if (!label) return null;
    return { label, reference, type: text(entry.valueType) || text(entry.type), description: text(entry.description),
        ...(typeof entry.required === 'boolean' ? { required: entry.required } : {}),
        ...(typeof entry.writable === 'boolean' ? { writable: entry.writable } : {}) };
}

export function libraryDeclarations(item: LibraryItem): DeclarationGroup[] {
    if ('__componentCombination' in item || item.package !== 'CustomComponents') return [];
    const manifest = record(item.manifest);
    return groups.flatMap(([key, label]) => {
        const values = manifest[key], entries = (Array.isArray(values) ? values : []).flatMap(value => {
            const current = field(value); if (!current) return [];
            const params = record(value).params;
            return [{ ...current, params: (Array.isArray(params) ? params : []).flatMap(param => field(param) || []) }];
        });
        return entries.length ? [{ label, entries }] : [];
    });
}

export function declarationSearchText(groups: DeclarationGroup[]): string[] {
    const words = (entry: DeclaredField) => [entry.label, entry.reference, entry.type, entry.description];
    return groups.flatMap(group => [group.label, ...group.entries.flatMap(entry => [...words(entry), ...entry.params.flatMap(words)])]);
}
