import { findComponent, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import type { Dataset } from '../../../features/data/DatasetDirectory';
import { selectAccess } from './access/model';
import { selectDataModel } from './model/selection';
import { sourceMode } from './request';
import { isPausedSource } from './source-state';

export function canChangeSourceMode(component: ScreenComponent | undefined, nextMode: number, currentMode: number) {
    if (!component || nextMode === currentMode || nextMode === 0 || nextMode === 5) return true;
    const key = component.key || String(component.chartConfig?.key || ''), frame = component.chartConfig?.chartFrame ?? findComponent(key)?.metadata.chartFrame;
    return (frame !== 'static' || key === 'ScreenMetricValue') && component.option.dataset !== undefined;
}

export function sourceModePatch(request: DataRecord, nextMode: number, component?: ScreenComponent): DataRecord {
    const currentMode = sourceMode(request);
    if (currentMode === nextMode || !canChangeSourceMode(component, nextMode, currentMode)) return {};
    return {
        requestDataType: nextMode,
        ...(request.accessBlueprintOutput !== undefined ? { accessBlueprintOutput: undefined } : {}),
        ...(currentMode === 3 && nextMode !== 3 && request.dataModelConfig !== undefined
            ? { inactiveDataModelConfig: request.dataModelConfig, dataModelConfig: undefined }
            : nextMode === 3 && request.inactiveDataModelConfig !== undefined
              ? { dataModelConfig: request.dataModelConfig ?? request.inactiveDataModelConfig, inactiveDataModelConfig: undefined }
              : {}),
        // 远程草稿切回静态再离开时，保留原缓存，避免被组件请求模板覆盖。
        ...(currentMode === 0 && component?.option.dataset !== undefined && (sourceMode(component.request) === 0 || request.staticDataset === undefined)
            ? { staticDataset: structuredClone(component.option.dataset) }
            : {})
    };
}

export function datasetBindingPatch(request: DataRecord, item: Dataset, component?: ScreenComponent): DataRecord {
    const next = item.kind === 'model' ? 3 : 4;
    if (!canChangeSourceMode(component, next, sourceMode(request))) return {};
    const patch = sourceModePatch(request, next, component);
    if (item.kind === 'access') return { ...patch, ...selectAccess(request, item.value) };
    const config = record(patch.dataModelConfig ?? request.dataModelConfig);
    return { ...patch, dataModelConfig: selectDataModel(config, item.value) };
}

export function klineSourceRequestChanged(before: unknown, after: unknown) {
    const source = (value: unknown) => {
        const request = { ...record(value) };
        delete request.requestInterval;
        delete request.requestIntervalUnit;
        return request;
    };
    const serialize = (value: unknown) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right))) : item);
    return serialize(source(before)) !== serialize(source(after));
}

export function resetKLineSourceInterval(component: ScreenComponent) {
    if ((component.key || component.chartConfig?.key) !== 'KLine') return;
    const period = record(component.option.period);
    if (period.sourceInterval && period.sourceInterval !== 'unknown') component.option.period = { ...period, sourceInterval: 'unknown' };
}

export function datasetModePatch(component: ScreenComponent): DataRecord {
    if ((component.key || component.chartConfig?.key) === 'InputsTimeline') return { dataMode: 'custom' };
    return component.option.dataMode === undefined ? {} : { dataMode: 'bound' };
}

export function suspendsComponentRequest(component: ScreenComponent) {
    const key = component.key || component.chartConfig?.key;
    if (key === 'InputsSelect' && (component.option.filterOptionsFromPage || record(component.option.biQuery).enabled)) return true;
    if (key === 'FloorPlanView' && component.option.mode === 'point-edit') return true;
    if (key === 'VideoWall' && component.option.sourceMode === 'industrial' && !['sample', 'pending'].includes(String(component.option.dataMode))) return true;
    if (isPausedSource(component)) return true;
    const explicit = component.option.comparisonMode === 'period' || ['ProcessDiagram', 'FloorPlanView', 'GeofencePanel'].includes(String(key));
    return explicit && ['pending', 'sample'].includes(String(component.option.dataMode));
}
