import type { ParsedMapData } from './core/types';

// NASA Earth Observatory，2004 年 8 月 Blue Marble Next Generation，全球等距圆柱投影。
// https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/#august
const earthPresets = {
    earth: { label: '真实地球影像', url: () => new URL('./assets/blue-marble-2004-08.jpg', import.meta.url).href },
    'earth-gold': { label: '鎏金地形', url: () => new URL('./assets/earth-gold-4k.webp', import.meta.url).href },
    'earth-ice': { label: '冰蓝浮雕', url: () => new URL('./assets/earth-ice-4k.webp', import.meta.url).href },
    'earth-jade': { label: '翡翠地貌', url: () => new URL('./assets/earth-jade-4k.webp', import.meta.url).href }
};

export type SurfaceImagery = keyof typeof earthPresets | 'style';
export const surfaceImageryOptions = [
    ...Object.entries(earthPresets).map(([value, { label }]) => ({ value, label })),
    { value: 'style', label: '样式颜色 / 自定义纹理' }
];

export function isSurfaceImagery(value: unknown): value is SurfaceImagery {
    return value === 'style' || typeof value === 'string' && Object.hasOwn(earthPresets, value);
}

export function earthTextureUrl(map: ParsedMapData, imagery: SurfaceImagery) {
    if (imagery === 'style' || !map.geojson || map.coordinateRange?.length !== 4) return undefined;
    const [west, north, east, south] = map.coordinateRange;
    if (west >= -180 && west < east && east <= 180 && south >= -90 && south < north && north <= 90) return earthPresets[imagery].url();
}