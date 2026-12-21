import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { FormField, Input, Switch, Textarea } from '@w3d/ui';
import { TypedValue } from '../../editors/screen/data/TypedValue';
import { customDefaultPath } from '../../editors/screen/custom/capabilities';

function JsonDefault({ label, value, change }: { label: string; value: unknown; change: (value: unknown) => void }) {
    const [invalid, setInvalid] = useState<string | null>(null);
    return <FormField label={label} error={invalid !== null ? '请输入有效的对象、数组或 null' : undefined}>{props =>
        <Textarea {...props} rows={3} value={invalid ?? JSON.stringify(value ?? null, null, 2)} onBlur={() => setInvalid(null)}
            onChange={event => {
                const text = event.target.value;
                try {
                    const parsed: unknown = JSON.parse(text);
                    if (parsed !== null && typeof parsed !== 'object') throw Error();
                    setInvalid(null);
                    change(parsed);
                } catch {
                    setInvalid(text);
                }
            }} />}</FormField>;
}

function PropertyInput({ property, label, change }: { property: DataRecord; label: string; change: (value: unknown) => void }) {
    const value = property.defaultValue, type = property.valueType ?? property.type ?? typeof value;
    if (type === 'object') return <JsonDefault label={label} value={value} change={change} />;
    if (type === 'boolean') return <FormField label={label}>{props =>
        <Switch {...props} aria-label={label} checked={value === true} onCheckedChange={change} />}</FormField>;
    if (type === 'number') return <FormField label={label}>{props =>
        <Input {...props} type="number" step="any" value={typeof value === 'number' ? value : ''} onChange={event => {
            const next = event.target.valueAsNumber;
            if (Number.isFinite(next)) change(next);
            else if (!event.target.validity.badInput) change(null);
        }} />}</FormField>;
    if (type === 'string') return <FormField label={label}>{props =>
        <Input {...props} value={String(value ?? '')} onChange={event => change(event.target.value)} />}</FormField>;
    return <div className="custom-property-any"><span>{label}</span><TypedValue label={label} value={value} change={change} /></div>;
}

export function PropertyDefaults({ manifest, disabled, change }: {
    manifest: DataRecord; disabled: boolean; change: (manifest: DataRecord) => void;
}) {
    const properties = Array.isArray(manifest.exposedProperties) ? manifest.exposedProperties : [];
    return <fieldset className="custom-property-defaults" disabled={disabled}>
        <legend>组件属性</legend>
        {properties.length === 0 && <p className="muted">当前组件没有公开属性。可通过提示词添加。</p>}
        {properties.map((item, index) => {
            const property = record(item), label = String(property.label || property.name || property.key || property.path || '未命名属性');
            return <div key={index + ':' + String(property.path || property.key || '')}>
                {customDefaultPath(property)
                    ? <PropertyInput property={property} label={label} change={defaultValue => change({
                        ...manifest, exposedProperties: properties.map((value, i) => i === index ? { ...property, defaultValue } : value),
                    })} />
                    : <p className="muted">{label}（由运行环境提供）</p>}
                {typeof property.description === 'string' && property.description && <small className="muted">{property.description}</small>}
            </div>;
        })}
    </fieldset>;
}
