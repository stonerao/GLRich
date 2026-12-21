import { record, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Select } from '@w3d/ui';
import { ModelFieldSettings } from './Editor';
import { changeModelFieldMapping, modelFieldList, modelFieldName } from './model';
import { modelFieldChoices, type ModelFieldOption } from '../constraints';

export function LegacyFieldMappings({ config, options, change }: { config: DataRecord; options: ModelFieldOption[]; change: (value: DataRecord) => void }) {
    const mapping = record(config.fieldMapping), edit = (patch: DataRecord) => change(changeModelFieldMapping(config, { ...mapping, ...patch }));
    const used = [...modelFieldList(mapping.dimensions), ...modelFieldList(mapping.metrics), mapping.series].map(modelFieldName).filter(Boolean);
    const choices = (kind: string, field: string) => {
        const available = modelFieldChoices(options, kind, [field], used);
        return available.some(item => item.value === field) || !field ? available : [...available, { value: field, label: field + ' · 当前引用，未在可选字段中找到' }];
    };
    return <section className="screen-request-section"><h3>维度、指标与系列</h3>
        {(['dimensions', 'metrics'] as const).map(kind => {
            const title = kind === 'dimensions' ? '维度' : '指标', values = modelFieldList(mapping[kind]);
            return <div key={kind}>{values.map((item, index) => {
                const field = modelFieldName(item);
                return <FieldRow label={title + ' ' + (index + 1)} key={index}><Select label={title + '字段 ' + (index + 1)} value={field} options={choices(kind === 'metrics' ? 'metric' : 'dimension', field)} onValueChange={field => edit({ [kind]: values.map((item, i) => i === index ? { ...record(item), field } : item) })} />
                    <div className="screen-template-actions"><ModelFieldSettings config={config} kind={kind} field={field} change={change} /><Button size="sm" variant="ghost" onClick={() => edit({ [kind]: values.filter((_, i) => i !== index) })}>{'移除' + title + ' ' + (index + 1)}</Button></div>
                </FieldRow>;
            })}<Button size="sm" variant="secondary" onClick={() => edit({ [kind]: [...values, { field: '', alias: '' }] })}>{'添加' + title}</Button></div>;
        })}
        {mapping.series ? <FieldRow label="系列"><Select label="系列字段" value={modelFieldName(mapping.series)} options={choices('series', modelFieldName(mapping.series))} onValueChange={field => edit({ series: { ...record(mapping.series), field } })} /><div className="screen-template-actions"><ModelFieldSettings config={config} kind="series" field={modelFieldName(mapping.series)} change={change} /><Button size="sm" variant="ghost" onClick={() => edit({ series: undefined })}>移除系列</Button></div></FieldRow> : <Button size="sm" variant="secondary" onClick={() => edit({ series: { field: '', alias: '' } })}>添加系列</Button>}
    </section>;
}
