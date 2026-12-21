import { useId } from 'react';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { TypedValue } from './Fields';
import { TemplateBindingSettings } from './template/Fields';
import { matchTransformFields, transformCoercionOptions, transformSource } from './transform/model';

export function TransformFields({ config, change, template, source, component }: { config: DataRecord; change: (value: DataRecord) => void; template?: unknown; source?: { data: unknown; response: unknown }; component?: ScreenComponent }) {
    const update = (patch: DataRecord) => change({ ...config, ...patch });
    const filters = Array.isArray(config.filters) ? config.filters : [], sort = Array.isArray(config.sort) ? config.sort : [], mapping = Array.isArray(config.fieldMapping) ? config.fieldMapping : [];
    const row = (key: string, list: unknown[], index: number, patch: DataRecord) => update({ [key]: list.map((item, i) => i === index ? { ...record(item), ...patch } : item) });
    const id = useId(), candidates = transformSource(config, source), fieldsId = id + '-fields', pathsId = id + '-paths';
    return <>
        <datalist id={pathsId}>{candidates.paths.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</datalist>
        <datalist id={fieldsId}>{candidates.fields.map(field => <option key={field} value={field} />)}</datalist>
        <FieldRow label="整理响应数据"><Switch aria-label="整理响应数据" checked={Boolean(config.enabled)} onCheckedChange={enabled => update({ enabled })} /></FieldRow>
        {config.enabled === true && <>
            <FieldRow label="数据路径"><CommitTextField label="响应数据路径" list={pathsId} value={config.extractPath} placeholder="data.rows" onValueCommit={extractPath => update({ extractPath })} /></FieldRow>
            <p className="muted">路径从完整响应读取，留空使用接口 data。可选择候选路径或直接输入。</p>
            <FieldRow label="最多记录数"><NumericField aria-label="最多记录数" min={0} nullable value={typeof config.limit === 'number' ? config.limit : null} placeholder="不限" onValueCommit={limit => update({ limit })} /></FieldRow>
            <section className="screen-request-section"><h3>筛选</h3>
                {filters.map((value, index) => { const item = record(value); return <div className="screen-request-section" key={index}>
                    <FieldRow label="字段"><CommitTextField label={'筛选字段 ' + (index + 1)} list={fieldsId} value={item.field} onValueCommit={field => row('filters', filters, index, { field })} /></FieldRow>
                    <FieldRow label="条件"><Select label={'筛选条件 ' + (index + 1)} value={String(item.operator || 'EQ')} options={[
                        ['EQ', '等于'], ['NE', '不等于'], ['CONTAINS', '包含'], ['NOT_CONTAINS', '不包含'], ['GT', '大于'], ['GTE', '大于或等于'], ['LT', '小于'], ['LTE', '小于或等于'], ['EMPTY', '为空'], ['NOT_EMPTY', '不为空']
                    ].map(([value, label]) => ({ value, label }))} onValueChange={operator => row('filters', filters, index, { operator })} /></FieldRow>
                    {!['EMPTY', 'NOT_EMPTY'].includes(String(item.operator)) && <div className="screen-request-typed"><TypedValue label={'筛选值 ' + (index + 1)} value={item.value} change={value => row('filters', filters, index, { value })} /></div>}
                    <Button size="sm" variant="ghost" onClick={() => update({ filters: filters.filter((_, i) => i !== index) })}>移除筛选</Button>
                </div>; })}
                <Button size="sm" variant="secondary" onClick={() => update({ filters: [...filters, { field: candidates.fields[0] || '', operator: 'EQ', value: '' }] })}>添加筛选</Button>
            </section>
            <section className="screen-request-section"><h3>排序</h3>
                {sort.map((value, index) => { const item = record(value); return <div className="screen-request-sort" key={index}>
                    <CommitTextField label={'排序字段 ' + (index + 1)} list={fieldsId} value={item.field} onValueCommit={field => row('sort', sort, index, { field })} />
                    <Select label={'排序方向 ' + (index + 1)} value={String(item.direction || 'ASC')} options={[{ value: 'ASC', label: '升序' }, { value: 'DESC', label: '降序' }]} onValueChange={direction => row('sort', sort, index, { direction })} />
                    <Button size="sm" variant="ghost" onClick={() => update({ sort: sort.filter((_, i) => i !== index) })}>移除</Button>
                </div>; })}
                <Button size="sm" variant="secondary" onClick={() => update({ sort: [...sort, { field: '', direction: 'ASC' }] })}>添加排序</Button>
            </section>
            <section className="screen-request-section"><h3>字段映射</h3>
                <Button size="sm" variant="secondary" onClick={() => update({ fieldMapping: matchTransformFields(config, component, candidates.fields) })}>自动匹配字段</Button>
                {mapping.map((value, index) => { const item = record(value); return <div className="screen-request-sort" key={index}>
                    <CommitTextField label={'来源字段 ' + (index + 1)} list={fieldsId} placeholder="来源字段" value={item.source} onValueCommit={source => row('fieldMapping', mapping, index, { source })} />
                    <CommitTextField label={'输出字段 ' + (index + 1)} placeholder="输出字段" value={item.target} onValueCommit={target => row('fieldMapping', mapping, index, { target })} />
                    <Button size="sm" variant="ghost" onClick={() => update({ fieldMapping: mapping.filter((_, i) => i !== index) })}>移除</Button>
                    <div className="screen-transform-mapping-operation"><FieldRow label="值转换">
                        <Select label={'字段值转换 ' + (index + 1)} options={transformCoercionOptions} value={String(item.operation || 'none')}
                            onValueChange={operation => row('fieldMapping', mapping, index, { operation: operation === 'none' ? undefined : operation })} />
                    </FieldRow></div>
                </div>; })}
                <Button size="sm" variant="secondary" onClick={() => update({ fieldMapping: [...mapping, { source: '', target: '' }] })}>添加字段映射</Button>
            </section>
        </>}
        <TemplateBindingSettings config={record(config.templateBinding)} transform={config} template={template} source={source} component={component} change={templateBinding => update({ templateBinding })} />
    </>;
}
