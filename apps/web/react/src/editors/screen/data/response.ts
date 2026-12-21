import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { applyComponentDataTransform } from '@w3d/screen-core/data';
import { prepareModelDataset } from './model/binding';
import { fixedAccessBinding, fixedAccessDataset } from './access/fixed';
import { isCanonicalModelDataset, markCanonicalModelDataset } from './model/field-names';
import { sourceMode } from './request';
import { radioDataset } from '../controls/radio-data';
import { treeDataset } from '../controls/tree-data';
import { selectSourceDataset } from '../controls/selectSource';
import { modelChoiceDataset, modelTreeDataset } from '../controls/model-choices';
import type { DataResponse } from './runtime';

export function responseDataset(component: ScreenComponent, leaf: DataRecord, result?: DataResponse | null) {
    const dataset = result ? applyComponentDataTransform(structuredClone(result.data), structuredClone(result.response), component) : null;
    const transform = record(record(component.request).dataTransformConfig);
    const mappings = Array.isArray(transform.fieldMapping) ? transform.fieldMapping.map(record) : [];
    // 复制会丢失运行时标记；提取原始响应或改写字段时不能再假定字段已还原。
    const preservesNames = !component.filter && !record(transform.templateBinding).enabled &&
        (!transform.enabled || !transform.extractPath && !mappings.some(item => item.target && item.source));
    const modelSource = sourceMode(leaf) === 3;
    const fixedAccess = sourceMode(leaf) === 4 ? fixedAccessBinding(leaf.dataAccessConfig) : null;
    const hasTargetOutput = transform.outputMode !== undefined && (transform.enabled || record(transform.templateBinding).enabled);
    if (fixedAccess && !hasTargetOutput && record(result?.response).blueprintOutputApplied !== true) return fixedAccessDataset(dataset, fixedAccess);
    if (result && modelSource && isCanonicalModelDataset(result.data) && preservesNames) markCanonicalModelDataset(dataset);
    const prepared = modelSource && !hasTargetOutput ? prepareModelDataset(dataset, record(leaf.dataModelConfig)) : dataset;
    const kind = component.key || component.chartConfig?.key;
    if (modelSource) {
        const config = record(leaf.dataModelConfig);
        if (kind === 'InputsRadioGroup') return modelChoiceDataset(prepared, config, false) ?? radioDataset(prepared, true);
        if (kind === 'InputsTreeSelect') return modelTreeDataset(prepared, config) ?? treeDataset(prepared);
        if (kind === 'InputsSelect' && !component.option.filterOptionsFromPage && !record(component.option.biQuery).enabled) return modelChoiceDataset(prepared, config, Boolean(component.option.filterScope)) ?? selectSourceDataset({ ...component, option: { ...component.option, dataset: prepared } }, true);
    }
    if (kind === 'InputsRadioGroup') return radioDataset(prepared, true);
    if (kind === 'InputsTreeSelect') return treeDataset(prepared);
    return kind === 'InputsSelect' ? selectSourceDataset({ ...component, option: { ...component.option, dataset: prepared } }, true) : prepared;
}
