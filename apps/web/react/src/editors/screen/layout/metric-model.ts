import { isCanonicalModelDataset, record, type AnalysisRow, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { modelColumnAliases, resolveSourceColumn } from '../data/model/columns';

export function metricModelFields(component: ScreenComponent, response: unknown, rows: AnalysisRow[]) {
    const option = component.option;
    if (!isCanonicalModelDataset(option.dataset) || !rows.length) return { option, error: '' };
    const aliases = modelColumnAliases(component.request, response);
    if (!aliases.length) return { option, error: '' };
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))], ambiguous = new Set<string>();
    const field = (value: unknown, active: boolean) => {
        if (typeof value !== 'string' || !value) return value;
        const resolved = resolveSourceColumn(value, columns, aliases, true);
        if (resolved.ambiguous && active) ambiguous.add(value);
        return resolved.ambiguous ? '' : resolved.column || value;
    };
    const aggregate = String(option.filterAggregate || ''), filterActive = Boolean(aggregate || option.filterScope);
    const fields = Object.fromEntries(Object.entries(record(option.filterFields)).map(([key, value]) => [key, field(value, filterActive)]));
    const contract = record(option.metricContract);
    const projected: DataRecord = {
        ...option,
        titleField: field(option.titleField || 'title', !aggregate),
        valueField: field(option.valueField || 'value', !aggregate),
        unitField: field(option.unitField || 'unit', !aggregate),
        dataTimeField: field(option.dataTimeField, Boolean(option.useInsightTheme || option.filterScope || aggregate)),
        filterFields: fields,
        filterMeasureField: field(option.filterMeasureField, Boolean(aggregate && aggregate !== 'onlineRate')),
        metricContract: {
            ...contract,
            denominatorField: field(contract.denominatorField, aggregate === 'ratio' || aggregate === 'capacityRatio'),
            referenceField: field(contract.referenceField, aggregate === 'difference'),
            sourceUnitField: field(contract.sourceUnitField, Boolean(aggregate))
        }
    };
    if (Array.isArray(option.qualityFields)) projected.qualityFields = option.qualityFields.map(value => field(value, Boolean(option.filterScope)));
    return { option: projected, error: ambiguous.size ? `模型字段或别名不唯一：${[...ambiguous].join('、')}，请调整字段映射或模型别名` : '' };
}
