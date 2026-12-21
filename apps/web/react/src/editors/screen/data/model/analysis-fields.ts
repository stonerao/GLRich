import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { extractSelectFields, type ModelRequestConfig } from '@w3d/screen-core/data';
import { hybridModes } from '../../charts/analysis/kinds';

type ModelComponent = Partial<Pick<ScreenComponent, 'key' | 'chartConfig' | 'option'>>;

export function analysisModelMode(component?: ModelComponent) {
    const key = component?.key || component?.chartConfig?.key, mode = component?.option?.analysisMode;
    return key && Object.hasOwn(hybridModes, key) ? hybridModes[key].find(item => item.value === mode && item.kind)?.value || '' : '';
}

export function analysisModelFields(config: DataRecord, component?: ModelComponent) {
    const mode = analysisModelMode(component), selections = record(config.analysisSelectFields);
    if (mode && Object.hasOwn(selections, mode)) {
        const value = selections[mode];
        return (Array.isArray(value) ? value : []).filter((field): field is string => typeof field === 'string' && Boolean(field.trim()));
    }
    return extractSelectFields({ config: config as ModelRequestConfig['dataModelConfig'] });
}

export function analysisModelRequest(config: DataRecord, component?: ModelComponent) {
    const mode = analysisModelMode(component);
    if (!mode || !Object.hasOwn(record(config.analysisSelectFields), mode)) return config;
    const selectFields = analysisModelFields(config, component);
    if (!selectFields.length) throw Error('请至少选择一个分析查询字段');
    return { ...config, selectFields };
}
