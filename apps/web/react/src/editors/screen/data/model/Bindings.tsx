import { useState } from 'react';
import { locateComponents, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, Select, Switch, Textarea } from '@w3d/ui';
import { usePageControlContext } from '../provider';
import { MapFields } from '../parameters/Map';
import { TypedValue } from '../TypedValue';

function ParameterPaths({ label, value, change, dynamic = false }: { label: string; value: unknown; change: (value: DataRecord) => void; dynamic?: boolean }) {
    const values = record(value), [error, setError] = useState('');
    return <section className="screen-request-section"><h4>{label}</h4>{Object.entries(values).map(([name, value], index) => {
        const config = typeof value === 'string' ? { sourceKey: value } : record(value), patch = (next: DataRecord) => change({ ...values, [name]: { ...config, ...next } });
        return <div className="screen-request-section" key={index}><FieldRow label="参数名"><CommitTextField label={label + '参数名 ' + (index + 1)} value={name} onValueCommit={next => {
            if (!next.trim() || next !== name && Object.hasOwn(values, next)) { setError('参数名不能为空或重复'); return; }
            const copy = { ...values }; delete copy[name]; copy[next] = value; setError(''); change(copy);
        }} /></FieldRow><FieldRow label="来源路径"><CommitTextField label={label + '来源路径 ' + (index + 1)} value={dynamic ? config.sourceKey : value} placeholder={dynamic ? 'plant 或 triggerContext.plant' : 'value 或 data.plant'} onValueCommit={path => change({ ...values, [name]: dynamic && typeof value !== 'string' ? { ...config, sourceKey: path } : path })} /></FieldRow>
            {dynamic && <><FieldRow label="转换表达式"><CommitTextField label={label + '转换表达式 ' + (index + 1)} value={config.transform} placeholder="例如 value，留空使用原值" onValueCommit={transform => patch({ transform })} /></FieldRow>
                <FieldRow label="使用缺省值"><Switch aria-label={label + '使用缺省值 ' + (index + 1)} checked={Object.hasOwn(config, 'fallback')} onCheckedChange={checked => {
                    const next = { ...config }; if (checked) next.fallback = null; else delete next.fallback; change({ ...values, [name]: next });
                }} /></FieldRow>{Object.hasOwn(config, 'fallback') && <div className="screen-request-typed"><TypedValue label={label + '缺省值 ' + (index + 1)} value={config.fallback} change={fallback => patch({ fallback })} /></div>}</>}
            <Button size="sm" variant="ghost" onClick={() => { const next = { ...values }; delete next[name]; change(next); }}>移除参数绑定 {index + 1}</Button>
        </div>;
    })}{error && <p className="form-error" role="alert">{error}</p>}<Button size="sm" variant="secondary" onClick={() => { let index = Object.keys(values).length + 1; while (Object.hasOwn(values, 'param' + index)) index++; change({ ...values, ['param' + index]: '' }); }}>添加{label}</Button></section>;
}

export function ModelBindings({ config, component, change }: { config: DataRecord; component?: ScreenComponent; change: (value: DataRecord) => void }) {
    const context = usePageControlContext(), bindings = record(config.parameterBindings), dependencies = (Array.isArray(bindings.sharedDependencies) ? bindings.sharedDependencies : []).map(record);
    const components = context ? locateComponents(context.document).filter(item => item.component.id !== component?.id && !item.component.isGroup && !item.component.isContainer).map(({ component }) => ({ value: component.id, label: String(component.chartConfig?.title || component.key || component.id) + ' · ' + component.id })) : [];
    const edit = (patch: DataRecord) => change({ ...config, parameterBindings: { ...bindings, ...patch } });
    const dependency = (index: number, patch: DataRecord) => edit({ sharedDependencies: dependencies.map((item, i) => i === index ? { ...item, ...patch } : item) });
    return <details className="screen-request-section"><summary>模型参数绑定</summary>
        <MapFields label="组件动态参数" value={config.dynamicParams} change={dynamicParams => change({ ...config, dynamicParams })} />
        <ParameterPaths label="动态参数映射" value={bindings.componentParams} dynamic change={componentParams => edit({ componentParams })} />
        <h4>跨组件参数</h4>{dependencies.map((item, index) => {
            const id = String(item.componentId || ''), options = components.some(item => item.value === id) || !id ? components : [...components, { value: id, label: id + ' · 当前引用' }];
            return <section className="screen-request-section" key={index}><FieldRow label="来源组件"><Select label={'绑定来源组件 ' + (index + 1)} value={id} options={options} placeholder="选择当前页面组件" onValueChange={componentId => dependency(index, { componentId })} /></FieldRow>
                <ParameterPaths label={'组件映射 ' + (index + 1)} value={item.mapTo} change={mapTo => dependency(index, { mapTo: Object.keys(mapTo).length ? mapTo : undefined })} />
                <FieldRow label="原路径列表"><Textarea aria-label={'原路径列表 ' + (index + 1)} rows={2} value={(Array.isArray(item.paths) ? item.paths : []).join('\n')} placeholder="每行一个路径，未提供具名映射时使用" onChange={event => dependency(index, { paths: event.target.value.split('\n').map(value => value.trim()).filter(Boolean), ...(Object.keys(record(item.mapTo)).length ? {} : { mapTo: undefined }) })} /></FieldRow>
                <Button size="sm" variant="ghost" onClick={() => edit({ sharedDependencies: dependencies.filter((_, i) => i !== index) })}>移除来源组件 {index + 1}</Button>
            </section>;
        })}<Button size="sm" variant="secondary" onClick={() => edit({ sharedDependencies: [...dependencies, { componentId: '', paths: [] }] })}>添加来源组件</Button>
        <section className="screen-request-section"><h4>静态绑定参数</h4><MapFields label="静态绑定参数" value={bindings.staticParams} change={staticParams => edit({ staticParams })} /><p className="muted">静态绑定最后应用，会覆盖同名参数。动态路径和跨组件值在请求时解析，0 与 false 按原值保留。</p></section>
    </details>;
}
