import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { modelArray } from './selection';
import { modelFieldName } from './field-settings/model';
import { modelVisualChannels } from './constraints';
import { analysisModelFields, analysisModelMode } from './analysis-fields';
import { MODEL_COMPLETE_RESULT_LIMIT } from './limits';

export function modelSummaryRows(config: DataRecord, component?: ScreenComponent) {
    const mapping = record(config.fieldMapping), encode = record(config.encodeMapping);
    const channels = modelVisualChannels(component);
    const count = (kind: string) => {
        const values = mapping[kind === 'metric' ? 'metrics' : 'dimensions'];
        const fields = Array.isArray(values) && values.length ? values.map(modelFieldName) : channels.filter(channel => channel.type === kind && channel.key !== 'seriesName').flatMap(channel => {
            const value = encode[String(channel.key)]; return (Array.isArray(value) ? value : [value]).map(modelFieldName);
        });
        return new Set(fields.filter(Boolean)).size;
    };
    const pagination = record(config.pagination), bindings = record(config.parameterBindings), type = String(config.modelType || '未设置');
    const series = [mapping.series, ...(Array.isArray(encode.seriesName) ? encode.seriesName : [encode.seriesName])].some(value => Boolean(modelFieldName(value)));
    return [
        ['模型名称', String(config.modelName || config.modelId || '未选择')], ['模型类型', ({ DETAIL: '明细', AGGREGATION: '统计', SQL: 'SQL', API: 'API' } as Record<string, string>)[type] || type],
        ['字段映射', analysisModelMode(component) ? '分析查询 ' + analysisModelFields(config, component).length + ' 个字段' : '维度 ' + count('dimension') + ' · 指标 ' + count('metric') + (series ? ' · 系列已配置' : '')],
        ...(!['SQL', 'API'].includes(type) ? [['筛选条件', String(modelArray(config.filters).length)], ['排序规则', String(modelArray(config.orderBy).length)]] : []),
        ['分页', config.completeResult === true ? '完整结果 · 最多 ' + MODEL_COMPLETE_RESULT_LIMIT + ' 条' : config.pagination ? '第 ' + (pagination.page ?? 1) + ' 页 · 每页 ' + (pagination.pageSize ?? 100) + ' 条' : '默认第 1 页 · 最多 100 条'],
        ['查询缓存', config.useCache === undefined ? '按模型设置' : config.useCache ? '允许' : '关闭'],
        ['参数配置', '手动 ' + Object.keys(record(config.parameters)).length + ' · 跨组件 ' + modelArray(bindings.sharedDependencies).length + ' · 动态 ' + Object.keys(record(bindings.componentParams)).length + ' · 静态 ' + Object.keys(record(bindings.staticParams)).length]
    ];
}
export function ModelSummary({ config, component }: { config: DataRecord; component?: ScreenComponent }) {
    return <section className="screen-request-summary" aria-label="模型绑定摘要"><h3>模型绑定</h3><dl>{modelSummaryRows(config, component).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>;
}
