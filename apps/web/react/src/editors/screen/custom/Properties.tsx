import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { FieldRow } from '@w3d/ui';
import { TypedValue } from '../data/Fields';
import { customOptionPath } from './capabilities';

function valueAt(option: DataRecord, path: (string | number)[], fallback: unknown): unknown {
    let value: unknown = option;
    for (const part of path) {
        if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return fallback;
        value = (value as DataRecord)[part];
    }
    return value;
}

export function CustomPropertyFields({ option, edit }: { option: DataRecord; edit: (update: (draft: DataRecord) => void) => void }) {
    const manifest = record(option.manifest), properties = Array.isArray(manifest.exposedProperties) ? manifest.exposedProperties : [];
    return <section className="custom-section"><h3>公开属性</h3>{properties.map((value, index) => {
        const property = record(value), path = customOptionPath(property), label = String(property.label || property.name || property.key || property.path || '');
        if (!label) return null;
        if (!path) return <p className="muted" key={index}>{label}：此路径不能在此编辑</p>;
        return <FieldRow label={label} key={index}><TypedValue label={label} value={valueAt(option, path, property.defaultValue)} change={next => edit(draft => writePath(draft, path, next))} /></FieldRow>;
    })}</section>;
}
