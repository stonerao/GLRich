import {
    findComponentById,
    record,
    type DataRecord,
    type ScreenComponent,
    type ScreenDocument
} from '@w3d/screen-core';
import { extractSelectFields, type ModelRequestConfig } from '@w3d/screen-core/data';
import { FILTER_OPERATOR_OPTIONS } from '@w3d/screen-core/blueprint';
import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import { fetchModel } from '../../../../../api/models';
import { readToken } from '../../../../../api/client';
import { useResource } from '../../../../../features/data/useResource';
import { ParameterValue } from '../parameters/Value';
import { TreeField } from '../parameters/TreeField';

function entries(value: unknown): DataRecord[] {
    let decoded = value;
    if (typeof value === 'string') {
        try {
            decoded = JSON.parse(value);
        } catch {
            return [];
        }
    }
    return (Array.isArray(decoded) ? decoded : []).map((item) =>
        typeof item === 'string' ? { name: item } : record(item)
    );
}

export function requestFieldOptions(target: ScreenComponent | undefined, mode: string, model: DataRecord = {}) {
    const request = record(target?.request),
        access = record(request.dataAccessConfig),
        config = record(request.dataModelConfig);
    const option = (field: DataRecord) => ({
        value: String(field.fieldName || field.name || field.field || ''),
        label: String(
            field.fieldAlias || field.alias || field.description || field.fieldName || field.name || field.field || ''
        )
    });
    if (mode === 'dynamicParams') return [];
    if (Number(request.requestDataType) === 4)
        return entries(access.inputParams)
            .map(option)
            .filter((item) => item.value);
    if (mode === 'parameters' && ['SQL', 'API'].includes(String(config.modelType)))
        return entries(
            config.sqlParameterOptions || (config.modelType === 'SQL' ? model.sqlParameters : model.apiParams)
        )
            .map(option)
            .filter((item) => item.value);
    const fields = entries(model.fields);
    if (fields.length) return fields.map(option).filter((item) => item.value);
    let names = extractSelectFields({ config: config as ModelRequestConfig['dataModelConfig'] });
    if (!names.length)
        names = entries(config.aggregations)
            .map((item) => String(item.field || ''))
            .filter(Boolean);
    if (!names.length)
        names = entries(config.filters)
            .map((item) => String(item.field || ''))
            .filter(Boolean);
    if (!names.length) names = Object.keys(record(config.fieldAliasMap));
    const dataset = target?.option.dataset,
        rows = Array.isArray(dataset) ? dataset : record(dataset).source;
    if (!names.length) names = Object.keys(record(Array.isArray(rows) ? rows[0] : undefined));
    return [...new Set(names)].map((name) => ({
        value: name,
        label: String(record(config.fieldAliasMap)[name] || name)
    }));
}

export function DataSettings({
    config,
    document,
    targets,
    change,
    disabled
}: {
    config: DataRecord;
    document: ScreenDocument;
    targets: string[];
    change: (patch: DataRecord) => void;
    disabled: boolean;
}) {
    const target = findComponentById(document, targets[0] || ''),
        request = record(target?.request),
        modelConfig = record(request.dataModelConfig);
    const access = Number(request.requestDataType) === 4,
        mode = access ? 'parameters' : String(config.targetParamType || 'parameters');
    const modelId = Number(request.requestDataType) === 3 ? String(modelConfig.modelId || '') : '';
    const resource = useResource(
        JSON.stringify([target?.id, modelId, readToken()]),
        (signal) => fetchModel(modelId, signal),
        Boolean(modelId)
    );
    const fields = requestFieldOptions(target, mode, record(resource.data)),
        mappings = entries(config.paramMappings);
    const patch = (value: DataRecord) => change({ targetParamType: mode, ...value });
    const update = (index: number, value: DataRecord) =>
        patch({ paramMappings: mappings.map((item, at) => (at === index ? { ...item, ...value } : item)) });
    return (
        <section className="blueprint-fields">
            <p className="muted">
                {target?.chartConfig?.title || '选择目标组件'} ·{' '}
                {access ? '数据接入' : Number(request.requestDataType) === 3 ? '数据模型' : '组件数据'}
            </p>
            <FieldRow label="目标参数类型">
                <Select
                    label="目标参数类型"
                    value={mode}
                    disabled={disabled}
                    options={
                        access
                            ? [{ value: 'parameters', label: '查询参数' }]
                            : [
                                  { value: 'filters', label: '过滤条件' },
                                  { value: 'parameters', label: '查询参数' },
                                  { value: 'dynamicParams', label: '动态参数' }
                              ]
                    }
                    onValueChange={(targetParamType) => change({ targetParamType })}
                />
            </FieldRow>
            {resource.error && (
                <p role="alert" className="form-error">
                    {resource.error}
                    <Button size="sm" variant="ghost" onClick={resource.reload}>
                        重试字段读取
                    </Button>
                </p>
            )}
            {resource.loading && (
                <p role="status" className="muted">
                    正在读取模型字段…
                </p>
            )}
            <h4>参数映射</h4>
            {mappings.map((mapping, index) => (
                <section className="blueprint-rule" key={index}>
                    <FieldRow label={'参数名 ' + (index + 1)}>
                        {fields.length ? (
                            <TreeField
                                label={'参数名 ' + (index + 1)}
                                value={String(mapping.paramKey || '')}
                                options={fields}
                                disabled={disabled}
                                change={(paramKey) => update(index, { paramKey })}
                            />
                        ) : (
                            <CommitTextField
                                label={'参数名 ' + (index + 1)}
                                value={mapping.paramKey}
                                disabled={disabled}
                                onValueCommit={(paramKey) => update(index, { paramKey })}
                            />
                        )}
                    </FieldRow>
                    <ParameterValue
                        config={mapping}
                        change={(value) => update(index, value)}
                        disabled={disabled}
                        prefix={'参数 ' + (index + 1) + ' '}
                    />
                    {mode === 'filters' && (
                        <>
                            <FieldRow label={'过滤运算符 ' + (index + 1)}>
                                <Select
                                    label={'过滤运算符 ' + (index + 1)}
                                    value={String(mapping.operator || 'EQ')}
                                    options={FILTER_OPERATOR_OPTIONS}
                                    disabled={disabled}
                                    onValueChange={(operator) => update(index, { operator })}
                                />
                            </FieldRow>
                            <FieldRow
                                label={'清除值 ' + (index + 1)}
                                hint="逗号分隔，空项表示空字符串。匹配时清除此字段的过滤条件。"
                            >
                                <CommitTextField
                                    label={'清除值 ' + (index + 1)}
                                    value={(Array.isArray(mapping.clearValues)
                                        ? mapping.clearValues
                                        : ['', '全部', 'all']
                                    ).join(',')}
                                    disabled={disabled}
                                    onValueCommit={(value) =>
                                        update(index, { clearValues: value ? value.split(',') : [] })
                                    }
                                />
                            </FieldRow>
                        </>
                    )}
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() => patch({ paramMappings: mappings.filter((_, at) => at !== index) })}
                    >
                        删除映射 {index + 1}
                    </Button>
                </section>
            ))}
            <Button
                size="sm"
                variant="secondary"
                disabled={disabled}
                onClick={() =>
                    patch({
                        paramMappings: [
                            ...mappings,
                            {
                                paramKey: '',
                                sourceType: 'event',
                                sourceValue: 'value',
                                ...(mode === 'filters' ? { operator: 'EQ', clearValues: ['', '全部'] } : {})
                            }
                        ]
                    })
                }
            >
                添加参数映射
            </Button>
        </section>
    );
}
