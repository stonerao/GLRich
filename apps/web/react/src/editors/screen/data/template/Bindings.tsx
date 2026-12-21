import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import type { DataTransformCoercion, DataTransformTemplateBindingItem } from '@w3d/screen-core/data';
import { TypedValue } from '../Fields';
import { transformCoercionOptions } from '../transform/model';

export function TemplateBindings({ bindings, sources, change, disabled }: {
    bindings: DataTransformTemplateBindingItem[]; sources: Array<{ path: string; label?: string; root?: true }>;
    change: (bindings: DataTransformTemplateBindingItem[]) => void; disabled?: boolean;
}) {
    const update = (index: number, patch: Partial<DataTransformTemplateBindingItem>) => change(bindings.map((item, i) => i === index ? { ...item, ...patch } : item));
    return <fieldset disabled={disabled} className="screen-template-bindings"><legend className="sr-only">模板字段绑定</legend>
        {bindings.map((item, index) => <section className="screen-request-section" key={index} aria-label={'绑定槽位 ' + (index + 1)}>
            <strong>{item.label || item.target}</strong><code>{item.target}</code>
            <FieldRow label="来源字段"><Select label={'绑定来源 ' + (index + 1)} value={item.source || '__unbound__'} disabled={disabled}
                options={[{ value: '__unbound__', label: '不绑定' }, ...sources.map(source => ({ value: source.path, label: source.label || source.path })),
                    ...(item.source && !sources.some(source => source.path === item.source) ? [{ value: item.source, label: item.source + '（当前来源未提供）' }] : [])]}
                onValueChange={source => update(index, { source: source === '__unbound__' ? '' : source,
                    ...(sources.some(item => item.path === source && item.root) ? { valueMode: 'typed' } : {}) })} /></FieldRow>
            {item.valueMode === 'typed' && <FieldRow label="值转换">
                <Select label={'绑定值转换 ' + (index + 1)} value={item.operation ?? 'none'} disabled={disabled} options={transformCoercionOptions}
                    onValueChange={operation => update(index, { operation: operation === 'none' ? undefined : operation as DataTransformCoercion })} />
            </FieldRow>}
            <FieldRow label="前缀"><CommitTextField label={'绑定前缀 ' + (index + 1)} value={item.prefix} onValueCommit={prefix => update(index, { prefix })} /></FieldRow>
            <FieldRow label="后缀"><CommitTextField label={'绑定后缀 ' + (index + 1)} value={item.suffix} onValueCommit={suffix => update(index, { suffix })} /></FieldRow>
            <div className="screen-request-typed"><TypedValue label={'绑定默认值 ' + (index + 1)} value={item.fallback ?? (item.valueMode === 'typed' ? null : '')} change={fallback => update(index, { fallback })} /></div>
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change(bindings.filter((_, i) => i !== index))}>移除槽位</Button>
        </section>)}
    </fieldset>;
}
