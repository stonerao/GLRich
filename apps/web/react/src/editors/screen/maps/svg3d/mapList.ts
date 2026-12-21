import { readGeoJson } from '../geojson';
import regions from './regions.json';

export interface MapLocation { adcode: string; name: string }
const index: Record<string, MapLocation[]> = { world: [{ adcode: '100000', name: '中国' }], ...regions };
const allLocations = Object.values(index).flat();
const namesByCode = new Map<string, string>();
for (const { adcode, name } of allLocations) {
    if (!namesByCode.has(adcode)) namesByCode.set(adcode, name);
}
const cache = new Map<string, string>();
export const hasMap = (code: string) => Object.hasOwn(index, code);
export const isMapChild = (parent: string, code: string) => (index[parent] || []).some(item => item.adcode === code);
export const mapLevel = (code: string) => code === '100000' ? 1 : /^\d{2}0000$/u.test(code) ? 2 : /^\d{4}00$/u.test(code) ? 3 : /^\d{6}$/u.test(code) ? 4 : 0;
export const mapChildren = (code: string) => (index[code] || []).filter(item => Object.hasOwn(index, item.adcode));
export const mapName = (code: string) => code === 'world' ? '世界' : code === '100000' ? '中国' : namesByCode.get(code) || code;
const builtinLocations = ['world', ...Object.keys(regions)].map(adcode => ({ adcode, name: mapName(adcode) }));
export const mapLocations = (): readonly MapLocation[] => builtinLocations;

export function findAdcodeByName(name: string, parentCode?: string): string | null {
    const candidates = parentCode ? index[parentCode] || [] : allLocations;
    const normalized = (value: string) => value.replace(/(?:特别行政区|壮族自治区|回族自治区|维吾尔自治区|自治区|省|市)$/u, '');
    const exact = candidates.filter(item => item.name === name), matches = exact.length ? exact : candidates.filter(item => normalized(item.name) === normalized(name));
    const codes = [...new Set(matches.map(item => item.adcode))];
    return codes.length === 1 ? codes[0] : null;
}

export async function loadMapGeoJsonText(code: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    if (!Object.hasOwn(index, code)) throw Error('无法识别地图区划代码：' + code);
    const cached = cache.get(code);
    if (cached !== undefined) return cached;
    const text = JSON.stringify(await readGeoJson(code, signal));
    signal?.throwIfAborted();
    cache.set(code, text);
    return text;
}
