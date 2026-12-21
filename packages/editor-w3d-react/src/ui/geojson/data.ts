import { asRecord, type Config } from '../../core/index.js';

export interface RegionOption { id: string; name: string }
export function geojsonLabelPatch(ids: unknown[]): Config {
    const visibleRegionIds = [...new Set(ids.map(id => String(id ?? '').trim()).filter(Boolean))];
    return { label: { enabled: visibleRegionIds.length > 0, mode: 'selected', visibleRegionIds } };
}
export function geojsonSourcePatch(sourceType: 'url' | 'inline', value: unknown, autoCenter = true): Config {
    return { sourceType, ...(sourceType === 'url' ? { url: value, data: null } : { data: value, ...(autoCenter ? { url: '' } : {}) }), ...(autoCenter ? { coordinateSystem: { centerMode: 'auto' } } : {}), ...geojsonLabelPatch([]) };
}
export function geojsonLabelIds(config: Config): string[] { const ids = asRecord(config.label).visibleRegionIds; return Array.isArray(ids) ? [...new Set(ids.map(id => String(id ?? '').trim()).filter(Boolean))] : []; }
export function geojsonMockMetrics(regions: RegionOption[]): Config[] { return regions.map((region, index) => ({ id: region.id, value: 45 + ((index * 17) % 55), height: 5 + (index % 4) * 3 })); }
