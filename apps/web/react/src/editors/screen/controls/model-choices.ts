import { datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, modelFieldName, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';

function channelFields(dataset: unknown, config: DataRecord, required: string[], optional: string[] = []) {
    const encode = record(config.encodeMapping), fields = Object.fromEntries([...required, ...optional].map(channel => {
        const value = Array.isArray(encode[channel]) ? (encode[channel] as unknown[])[0] : encode[channel];
        return [channel, typeof value === 'string' ? value : ''];
    }));
    if (required.some(channel => !fields[channel])) return null;
    const meta = record(dataset), input = !Array.isArray(dataset) && !Array.isArray(meta.source) && Array.isArray(meta.records) ? { ...meta, source: meta.records } : dataset;
    const shape = datasetRows(input, true), columns = new Set(shape.rows.length ? shape.rows.flatMap(row => Object.keys(row)) : shape.dimensions);
    const aliases = record(config.fieldAliasMap), selectedAliases = record(config.selectFieldsAlias), mapping = record(config.fieldMapping);
    const definitions = [...Array.isArray(mapping.dimensions) ? mapping.dimensions : [], ...Array.isArray(mapping.metrics) ? mapping.metrics : [], mapping.series];
    const labels: Record<string, string> = { label: '显示标题', value: '选中值', id: '节点 ID', parentId: '父节点 ID' };
    const resolved = Object.fromEntries(Object.entries(fields).filter(([, field]) => field).map(([channel, field]) => {
        const definition = definitions.map(record).find(item => item.field === field);
        const alias = String(selectedAliases[field] || aliases[field] || definition?.alias || field), key = modelFieldName(dataset, field, alias, name => columns.has(name));
        if (shape.rows.length && !columns.has(key)) throw Error(`数据模型缺少${labels[channel] || channel}字段：${field}`);
        return [channel, key];
    }));
    return { rows: shape.rows, fields: resolved };
}

export function modelChoiceDataset(dataset: unknown, config: DataRecord, typedValues: boolean) {
    const result = channelFields(dataset, config, ['label', 'value']);
    return result && result.rows.map(row => ({ label: String(row[result.fields.label] ?? ''), value: typedValues ? row[result.fields.value] : String(row[result.fields.value] ?? '') }));
}

export function modelTreeDataset(dataset: unknown, config: DataRecord) {
    const result = channelFields(dataset, config, ['id', 'label'], ['parentId']);
    if (!result) return null;
    return isCanonicalModelDataset(dataset) ? markCanonicalModelDataset(result.rows) : result.rows;
}

export function modelTreeFields(component: ScreenComponent, remote: boolean) {
    const option = component.option, request = record(component.request), fallback = record(option.fieldMapping);
    if (!remote || Number(request.requestDataType) !== 3) return fallback;
    const result = channelFields(option.dataset, record(request.dataModelConfig), ['id', 'label'], ['parentId']);
    return result ? { ...fallback, ...result.fields } : fallback;
}
