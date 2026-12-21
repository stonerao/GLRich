import { resolveFloorConfig, resolveFloorOrder } from '@w3d/components/catalog';
import { asRecord } from './document.js';
import type { Config } from './types.js';

export interface FloorRow { key: string; index: string; source: string | null; raw: unknown; meshes: string[]; animate: boolean }
export function prepareFloorRows(config: Config): FloorRow[] {
    const map = asRecord(config.floorMap);
    return [...resolveFloorOrder(Object.keys(map), config.floorOrder).keys()].map((index, at) => {
        const raw = structuredClone(map[index]), value = resolveFloorConfig(raw);
        return { key: 'floor-' + at, index, source: index, raw, meshes: value.meshes.map(String), animate: value.animate };
    });
}
export function floorConfiguration(rows: FloorRow[], config: Config, loaderId: string | null): { floorMap: Config; floorOrder: string[]; customOffsets: Config; selectedLoaderId: string | null } {
    const seen = new Set<string>();
    for (const row of rows) { if (!row.index.trim()) throw new Error('楼层索引不能为空'); if (seen.has(row.index)) throw new Error('楼层索引重复：' + row.index); seen.add(row.index); }
    const offsets = asRecord(config.customOffsets), remapped = new Map(Object.entries(offsets).filter(([key]) => !Object.hasOwn(asRecord(config.floorMap), key)));
    for (const row of rows) if (row.source !== null && Object.hasOwn(offsets, row.source)) remapped.set(row.index, structuredClone(offsets[row.source]));
    return {
        floorMap: Object.fromEntries(rows.map(row => {
            const original = resolveFloorConfig(row.raw), unchanged = row.source !== null && JSON.stringify(original.meshes.map(String)) === JSON.stringify(row.meshes) && original.animate === row.animate;
            return [row.index, unchanged ? structuredClone(row.raw) : { ...asRecord(row.raw), meshes: [...row.meshes], animate: row.animate, loaderId }];
        })),
        floorOrder: rows.map(row => row.index), customOffsets: Object.fromEntries(remapped), selectedLoaderId: loaderId
    };
}
