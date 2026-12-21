import { record, writePath, type DataRecord } from '@w3d/screen-core';
import type { AgentExposedProperty } from '../../../api/agent/types';

const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
const sourceFields = new Set(['manifest', 'template', 'script', 'style', 'componentId', 'componentName']);
const previewManagedFields = new Set([...sourceFields, 'dataset', 'currentValue']);
const valueTypes = new Set(['string', 'number', 'boolean', 'object', 'any']);

export function customOptionPath(property: DataRecord): (string | number)[] | null {
    const declared = typeof property.path === 'string' ? property.path.trim() : '';
    const parts = declared ? declared.split('.') : [String(property.key || property.name || '')];
    if (declared && parts.shift() !== 'option') return null;
    if (!parts.length || parts.some(part => !part || forbidden.has(part))) return null;
    return declared ? parts.map(part => /^(0|[1-9]\d*)$/u.test(part) ? Number(part) : part) : parts;
}

export function customDefaultPath(property: DataRecord) {
    const path = customOptionPath(property);
    if (!path || previewManagedFields.has(String(path[0])) || typeof path[0] !== 'string' ||
        path.some(part => typeof part === 'number' && part > 1023)) return null;
    return path;
}

export function customOptionWithDefaults(option: DataRecord): DataRecord {
    const { exposedProperties } = record(option.manifest);
    if (!Array.isArray(exposedProperties) || !exposedProperties.length) return option;
    const resolved = { ...option }, copied = new Set<string>();
    for (const item of exposedProperties) {
        const property = record(item), path = customDefaultPath(property);
        if (!path || property.defaultValue === undefined) continue;
        let parent: unknown = resolved;
        for (const part of path.slice(0, -1)) {
            if (!parent || typeof parent !== 'object') break;
            parent = Object.hasOwn(parent, part) ? (parent as DataRecord)[part] : undefined;
        }
        if (parent !== undefined && (!parent || typeof parent !== 'object' || Object.hasOwn(parent, path[path.length - 1]))) continue;
        const root = String(path[0]);
        if (path.length > 1 && !copied.has(root)) {
            resolved[root] = Object.hasOwn(resolved, root) ? structuredClone(resolved[root]) : undefined;
            copied.add(root);
        }
        writePath(resolved, path, structuredClone(property.defaultValue));
    }
    return resolved;
}

export function customAgentProperties(option: DataRecord): AgentExposedProperty[] {
    const manifest = record(option.manifest), entries = Array.isArray(manifest.exposedProperties) ? manifest.exposedProperties : [];
    const properties = entries.flatMap(item => {
        const property = record(item), parts = customOptionPath(property), label = String(property.label || property.name || property.key || property.path || '').slice(0, 160);
        const valueType = String(property.valueType || property.type || 'any');
        if (!parts || !label || sourceFields.has(String(parts[0])) || parts.some(part => typeof part === 'string' && part.includes('.'))) return [];
        const path = 'option.' + parts.join('.');
        if (path.length > 256) return [];
        return [{ label, path, valueType: (valueTypes.has(valueType) ? valueType : 'any') as AgentExposedProperty['valueType'], writable: property.writable === true && valueTypes.has(valueType) }];
    });
    return properties.map(property => ({ ...property, writable: property.writable && !properties.some(other => !other.writable && (property.path === other.path || property.path.startsWith(other.path + '.'))) }));
}
