import type { LayerType } from '../layers/types';
import { areaReferences, type MapArea } from '../regions';

export function mockLayerDataset(type: LayerType, areas: readonly MapArea[]) {
    const references = new Map<unknown, number>();
    for (const area of areas) {
        for (const reference of new Set(areaReferences(area))) {
            references.set(reference, (references.get(reference) ?? 0) + 1);
        }
    }
    const candidates = areas.flatMap(area => {
        const reference = [area.name, area.regionKey, area.id].find(value => references.get(value) === 1);
        return reference === undefined ? [] : [{ reference, name: area.name || reference }];
    });
    const count = Math.min(candidates.length, 8);
    const selected = Array.from({ length: count }, (_, i) => candidates[Math.floor(i * candidates.length / count)]);
    const isMigration = type === 'migrateMap';
    const dimensions = isMigration ? ['area', 'name', 'destArea', 'destName', 'measure'] : ['area', 'name', 'measure'];
    const source = isMigration
        ? selected.slice(1).map((target, i) => [selected[0].reference, selected[0].name, target.reference, target.name, 25 + i * 10])
        : selected.map((area, i) => [area.reference, area.name, 30 + i * 10]);
    return { dimensions, sourceHeader: false, source };
}
