import { useEffect, useMemo } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { useComponentData, useComponentPreview, useCurrentComponentSource } from '../../../data/provider';
import type { SvgMapController } from '../Controller';
import type { MapLayer } from '../model';

export interface ModelPreviewRequest { binding: string; revision: number }
const layerRequestAttr = Object.freeze({ x: 0, y: 0, w: 0, h: 0 });
export function useLayerComponent(component: ScreenComponent, layer: MapLayer, owner?: string) {
    const key = JSON.stringify(layer.dataBinding), polling = JSON.stringify([record(component.request).requestInterval, record(component.request).requestIntervalUnit]);
    return useMemo<ScreenComponent>(() => ({ id: owner ? component.id + ':svg3d-preview:' + owner + ':' + layer.id : component.id + ':svg3d-layer:' + layer.id,
        key: component.key, chartConfig: component.chartConfig, attr: layerRequestAttr, option: { dataset: null },
        request: { requestDataType: 3, dataModelConfig: owner ? { ...layer.dataBinding, refreshTimestamp: 'svg3d-preview:' + owner } : layer.dataBinding, requestInterval: owner ? 0 : record(component.request).requestInterval, requestIntervalUnit: record(component.request).requestIntervalUnit } }), [component.id, component.key, component.chartConfig, layer.id, key, polling, owner]);
}
interface SourceProps { component: ScreenComponent; layer: MapLayer; controller: SvgMapController; report: (id: string, error: string, loading?: boolean) => void; owner?: string; retryRevision?: number; claimRetry?: (layerId: string, key: string) => boolean }
export function ModelLayerSource({ component, layer, controller, report, owner, retryRevision = 0, claimRetry }: SourceProps) {
    const virtual = useLayerComponent(component, layer, owner), result = useComponentData(virtual), dataset = result.component.option.dataset;
    useEffect(() => { controller.setModelData(layer.id, record(layer.dataBinding), dataset); report(layer.id, result.error, result.loading); }, [controller, layer.id, virtual, dataset, result.error, result.loading, report]);
    // 图层重挂若已自行发起请求，本次重试仍算领取，避免失败后再次自动重试。
    useEffect(() => { if (retryRevision && claimRetry?.(layer.id, result.requestIdentity) && result.error && result.canRefresh) result.refresh(); }, [retryRevision, claimRetry, layer.id, result.error, result.canRefresh, result.requestIdentity, result.refresh]);
    useEffect(() => () => report(layer.id, ''), [layer.id, report]); return null;
}
export function CachedModelLayerSource({ component, layer, controller }: Omit<SourceProps, 'report'>) {
    const virtual = useLayerComponent(component, layer), result = useComponentPreview(virtual), current = useCurrentComponentSource(virtual);
    const dataset = current ? result.component.option.dataset : undefined;
    useEffect(() => controller.setModelData(layer.id, record(layer.dataBinding), dataset), [controller, virtual, dataset]); return null;
}
