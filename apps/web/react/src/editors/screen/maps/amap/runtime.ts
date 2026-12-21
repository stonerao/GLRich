import { record, type DataRecord } from '@w3d/screen-core';
import { amapCenter, type AmapData } from './model';

interface Overlay { setMap(map: NativeMap | null): void }
interface NativeMap {
    add(layers: unknown[]): void;
    remove(layers: unknown[]): void;
    setMapStyle(style: string): void;
    setStatus(status: DataRecord): void;
    destroy(): void;
    on(name: string, callback: (event?: unknown) => void): void;
    off(name: string, callback: (event?: unknown) => void): void;
}
export interface AmapSDK {
    Map: new (host: HTMLElement, options: DataRecord) => NativeMap;
    Marker: new (options: DataRecord) => Overlay;
    CircleMarker: new (options: DataRecord) => Overlay;
    Pixel: new (x: number, y: number) => unknown;
    TileLayer: { Satellite: new (options: DataRecord) => unknown; RoadNet: new (options: DataRecord) => unknown; Traffic: new (options: DataRecord) => unknown };
}
export type AmapLoader = (key: string) => Promise<AmapSDK>;
let sdkLoad: { key: string; promise: Promise<AmapSDK> } | null = null;
export const loadAmapSDK: AmapLoader = key => {
    if (sdkLoad && sdkLoad.key !== key) return Promise.reject(Error('同一页面的高德地图需要使用相同 Key；更换后请重新加载页面'));
    if (!sdkLoad) sdkLoad = { key, promise: import('@amap/amap-jsapi-loader').then(({ default: loader }) => loader.load({ key, version: '1.4.15', plugins: ['AMap.PlaceSearch', 'AMap.AutoComplete'] }) as Promise<AmapSDK>) };
    return sdkLoad.promise;
};

export function createAmapMap(sdk: AmapSDK, host: HTMLElement, options: DataRecord, onReady: () => void, onError: (reason: unknown) => void) {
    const map = new sdk.Map(host, { resizeEnable: true, zoom: options.amapZindex, center: amapCenter(options), lang: options.lang, features: options.features, pitch: options.pitch, skyColor: options.skyColor, viewMode: options.viewMode, showLabel: options.showLabel, willReadFrequently: true });
    const layers: unknown[] = []; let markers: Overlay[] = [], disposed = false;
    const release = () => {
        if (disposed) return; disposed = true;
        map.off('complete', onReady); map.off('error', onError);
        try { for (const marker of markers) marker.setMap(null); map.remove(layers); } finally { map.destroy(); }
        markers = [];
    };
    try {
        map.on('complete', onReady); map.on('error', onError);
        map.setMapStyle('amap://styles/' + (options.amapStyleKeyCustom || options.amapStyleKey));
        for (const [name, Factory] of [['satelliteTileLayer', sdk.TileLayer.Satellite], ['roadNetTileLayer', sdk.TileLayer.RoadNet], ['trafficTileLayer', sdk.TileLayer.Traffic]] as const) {
            const config = record(options[name]);
            if (config.show) { const value = { ...config }; delete value.show; layers.push(new Factory(value)); }
        }
        if (layers.length) map.add(layers);
    } catch (reason) { release(); throw reason; }
    return {
        replace(data: AmapData) {
            if (disposed) return 0;
            const next: Overlay[] = []; let skipped = data.rejected;
            try {
                for (const point of options.mapMarkerType === 'Marker' || options.mapMarkerType === 'CircleMarker' ? data.points : []) {
                    if (options.mapMarkerType === 'CircleMarker' && point.radius === null) { skipped++; continue; }
                    const marker = options.mapMarkerType === 'Marker' ? new sdk.Marker({ position: point.position, offset: new sdk.Pixel(-13, -30) }) : new sdk.CircleMarker({ ...record(options.marker), center: point.position, radius: point.radius });
                    next.push(marker); marker.setMap(map);
                }
            } catch (reason) { for (const marker of next) marker.setMap(null); throw reason; }
            for (const marker of markers) marker.setMap(null); markers = next;
            return skipped;
        },
        interactive(enabled: boolean) { if (!disposed) map.setStatus({ dragEnable: enabled, zoomEnable: enabled, doubleClickZoom: enabled, keyboardEnable: enabled, scrollWheel: enabled, touchZoom: enabled, rotateEnable: enabled && options.viewMode === '3D', pitchEnable: enabled && options.viewMode === '3D' }); },
        release
    };
}
