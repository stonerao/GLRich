import { readGeoJson } from '../geojson';
import regions from '../svg3d/regions.json';
import { createRegionCatalog, type RegionData } from './model';

const modules: Record<string, () => Promise<RegionData>> = Object.create(null);
modules.china = () => readGeoJson('100000');
for (const code of Object.keys(regions)) modules[code] = () => readGeoJson(code);
export const regionCatalog = createRegionCatalog(modules, () => readGeoJson('100000-no-islands'));
