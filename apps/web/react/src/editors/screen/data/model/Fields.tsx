import { useCallback, useMemo, useState } from 'react';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Select, Switch } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { fetchModel, type SavedModel } from '../../../../api/models';
import { useResource } from '../../../../features/data/useResource';
import { usePageControlContext } from '../provider';
import { ModelPicker } from './Picker';
import { ModelConnectionTest } from './Connection';
import { modelArray as array, selectDataModel } from './selection';
import { ModelQueryFields } from './Query';
import { ModelParameters } from './Parameters';
import { ModelBindings } from './Bindings';
import { ModelFieldSettings } from './field-settings/Editor';
import { LegacyFieldMappings } from './field-settings/Legacy';
import { changeModelFieldMapping, channelModelConfig } from './field-settings/model';
import { modelBindingFields as names, modelFieldChoices, modelVisualChannels } from './constraints';
import { analysisModelFields, analysisModelMode } from './analysis-fields';

function fieldsOf(model: SavedModel | null) {
    let config = model?.modelConfig;
    if (typeof config === 'string') { try { config = JSON.parse(config); } catch { config = {}; } }
    return array(model?.fields ?? record(config).fields).filter(field => typeof field.fieldName === 'string' && field.visible !== 0 && field.visible !== false);
}
function FieldSelection({ label, value, options, multiple, disabled, change }: {
    label: string; value: unknown; options: { value: string; label: string; disabled?: boolean }[]; multiple?: boolean; disabled?: boolean; change: (value: string | string[] | undefined) => void;
}) {
    const selected = names(value), choices = [...options];
    for (const field of selected) if (!choices.some(item => item.value === field)) choices.push({ value: field, label: field + ' · 当前引用，未在可选字段中找到' });
    if (!multiple && selected.length <= 1) return <div className="screen-model-field"><Select label={label} value={selected[0] || ''} placeholder="选择字段" options={choices} disabled={disabled} onValueChange={change} />
        <Button size="sm" variant="ghost" disabled={!selected.length} onClick={() => change(undefined)}>清除</Button></div>;
    return <div className="screen-request-map">
        {selected.map((field, index) => <div className="screen-model-field" key={index}>
            <Select label={label + ' ' + (index + 1)} value={field} disabled={disabled} options={choices.map(item => ({ ...item, disabled: item.disabled || item.value !== field && selected.includes(item.value) }))}
                onValueChange={next => change(selected.map((item, i) => i === index ? next : item))} />
            <Button size="sm" variant="ghost" aria-label={'移除' + label + ' ' + field} onClick={() => change(selected.filter((_, i) => i !== index))}>移除</Button>
        </div>)}
        {multiple && <Select label={'添加' + label} value="" disabled={disabled} placeholder={'添加' + label} options={options.filter(item => !selected.includes(item.value))} onValueChange={next => change([...selected, next])} />}
    </div>;
}

export function ModelFields({ config, change, component, clear, queryOptions, directory = true }: { config: DataRecord; change: (value: DataRecord) => void; component?: ScreenComponent; clear?: () => void; directory?: boolean; queryOptions?: { labelPrefix?: string; allowFilters?: boolean; allowManualFields?: boolean } }) {
    const id = String(config.modelId || '');
    const scope = usePageControlContext()?.scope, token = readToken(), owner = useMemo(() => ({ scope, token }), [scope, token]);
    const [testedFields, setTestedFields] = useState<{ id: string; owner: typeof owner; fields: DataRecord[] } | null>(null);
    const connectionFields = useCallback((fields: DataRecord[]) => setTestedFields({ id, owner, fields }), [id, owner]);
    const [picker, setPicker] = useState(false), [removing, setRemoving] = useState<{ config: DataRecord; token: typeof token } | null>(null), [removeError, setRemoveError] = useState('');
    const detail = useResource(id, signal => fetchModel(id, signal), Boolean(id), owner);
    const selected = detail.data;
    const chooseModel = (model: SavedModel) => { if (readToken() !== token) return; if (model.id !== id) change(selectDataModel(config, model)); setPicker(false); };
    const fieldConfig = useMemo(() => selected?.modelType && selected.modelType !== config.modelType ? { ...config, modelType: selected.modelType } : config, [config, selected?.modelType]);
    const declaredFields = fieldsOf(selected);
    const fields = declaredFields.length ? declaredFields : testedFields?.id === id && testedFields.owner === owner ? testedFields.fields : [];
    const fieldOptions = fields.map(field => ({ value: String(field.fieldName), label: String(field.fieldAlias || field.fieldComment || field.fieldName) + ' · ' + field.fieldName + (field.dataType ? ' (' + field.dataType + ')' : ''), dataType: field.dataType ?? field.fieldType }));
    const analysisMode = analysisModelMode(component), channels = analysisMode ? [] : modelVisualChannels(component), mapping = record(config.encodeMapping), used = channels.flatMap(channel => names(mapping[channel.key]));
    const componentKey = component?.key || component?.chartConfig?.key, queryLabel = queryOptions?.labelPrefix || '组件模型';
    const controlChannels = componentKey === 'InputsSelect' || componentKey === 'InputsRadioGroup' ? ['label', 'value'] : componentKey === 'InputsTreeSelect' ? ['id', 'label', 'parentId'] : [];
    return <>
        <div className="screen-template-actions">
            {directory && <Button variant="secondary" onClick={() => setPicker(true)}>{String(selected?.modelName || config.modelName || '选择模型')}</Button>}
            {clear && id && <Button variant="ghost" onClick={() => { setRemoving({ config, token }); setRemoveError(''); }}>清除绑定</Button>}
        </div>
        {detail.error && <p className="form-error" role="alert">{detail.error} <Button size="sm" onClick={detail.reload}>重试</Button></p>}
        {id && detail.loading && <p className="muted" role="status">正在读取模型字段…</p>}
        {selected?.status === 0 && <p className="form-error" role="alert">当前模型已禁用，请启用模型或选择其他模型。</p>}
        <ModelParameters config={config} definitions={array(selected?.sqlParameters ?? selected?.apiParams ?? config.sqlParameterOptions)} change={change} />
        {component && id && <ModelConnectionTest component={component} config={config} disabled={selected?.status === 0} onFields={connectionFields} />}
        {id && <ModelBindings key={id} config={config} component={component} change={change} />}
        {id && <section className="screen-request-section"><h3>字段绑定</h3>
            {!fieldOptions.length && <p className="muted">模型未声明字段。可在模型管理中解析并保存字段，也可保留已有绑定。</p>}
            {channels.map(channel => <FieldRow label={channel.name + (channel.required ? ' *' : '')} key={channel.key}>
                <FieldSelection label={channel.name} multiple={channel.multiple && (channel.key !== 'y' || !names(mapping.seriesName).length)} disabled={channel.key === 'seriesName' && names(mapping.y).length > 1} value={mapping[channel.key]} options={modelFieldChoices(fieldOptions, controlChannels.includes(channel.key) ? 'any' : channel.type, names(mapping[channel.key]), used)} change={value => {
                    const next = { ...mapping }; if (value === undefined || Array.isArray(value) && !value.length) delete next[channel.key]; else next[channel.key] = value;
                    const updated = channelModelConfig({ ...fieldConfig, encodeMapping: next }, channels);
                    change(changeModelFieldMapping(updated, updated.fieldMapping));
                }} />
                <div className="screen-template-actions">{names(mapping[channel.key]).map(field => <ModelFieldSettings key={field} config={fieldConfig} kind={channel.key === 'seriesName' ? 'series' : channel.type === 'metric' ? 'metrics' : 'dimensions'} field={field} change={value => change(channelModelConfig(value, channels))} />)}</div>
            </FieldRow>)}
            {analysisMode && <FieldRow label="分析查询字段"><FieldSelection label="分析查询字段" multiple value={analysisModelFields(config, component)} options={fieldOptions} change={value => change({ ...config, analysisSelectFields: { ...record(config.analysisSelectFields), [analysisMode]: names(value) } })} /></FieldRow>}
            {!analysisMode && !channels.length && <FieldRow label="查询字段"><FieldSelection label="查询字段" multiple value={config.selectFields} options={fieldOptions} change={selectFields => change({ ...config, selectFields })} /></FieldRow>}
            {!analysisMode && !channels.length && <LegacyFieldMappings config={fieldConfig} options={fieldOptions} change={change} />}
            <p className="muted">{analysisMode ? '选择分析展示、筛选和联动所需的全部字段，并在“展示与统计”中设置对应映射。已有别名和字段转换继续生效，分页或聚合会影响分析口径。切回原有模式时保留原通道绑定。' : (componentKey === 'ScatterLogarithmicRegression' ? 'X、Y 和气泡大小使用数值字段；名称与分组支持文本或数字。' : componentKey === 'Graph' || componentKey === 'Sankey' ? '节点标识与类别支持文本或数字；数值使用数值字段。' : componentKey === 'MapAmap' ? '经纬度支持数值或数字文本，圆形标记数值使用数值字段。' : componentKey === 'TriangleBar' ? 'X 轴分类支持文本或数字，Y 轴使用数值字段。' : controlChannels.length ? '控件标题与编号可使用文本、数字等字段。' : '维度支持文本、日期或数值字段；指标使用数值字段，未声明数据类型的字段仍可选择。') + '同一字段不能重复绑定。使用系列前，请将Y轴缩减为一个字段。'}切换模型会清除原字段绑定、筛选和参数绑定；确认应用后可整体撤销。</p>
        </section>}
        {id && <details className="screen-request-section"><summary>模型查询配置</summary>
            <ModelQueryFields config={config} change={change} fieldOptions={fieldOptions} labelPrefix={queryLabel} parameters={false} filtering={queryOptions?.allowFilters || !['SQL', 'API'].includes(String(selected?.modelType || config.modelType))} allowManualFields={queryOptions?.allowManualFields} allowCompleteResult />
            <FieldRow label="使用查询缓存"><Switch aria-label={queryLabel + '使用查询缓存'} checked={config.useCache !== false} onCheckedChange={useCache => change({ ...config, useCache })} /></FieldRow>
        </details>}
        {picker && <ModelPicker current={id} sourceId={String(config.datasourceId || '')} choose={chooseModel} close={() => setPicker(false)} />}
        {removing && <Dialog open onOpenChange={open => { if (!open) setRemoving(null); }}><DialogContent title="清除模型绑定" description="确认后切回静态数据，外层确认时恢复已有静态缓存。工程保存后持久化，可单步撤销。">
            {removeError && <p className="form-error" role="alert">{removeError}</p>}<div className="screen-request-actions"><Button variant="secondary" onClick={() => setRemoving(null)}>保留模型绑定</Button><Button onClick={() => {
                if (config !== removing.config || readToken() !== removing.token) { setRemoveError('模型配置或身份已改变，请重新打开'); return; }
                clear?.(); setRemoving(null);
            }}>确认清除绑定</Button></div>
        </DialogContent></Dialog>}
    </>;
}
