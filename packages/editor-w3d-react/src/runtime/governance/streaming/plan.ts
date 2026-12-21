import type { ManifestChunk } from '../manifest/data.js';
import type { governanceSettings } from '../settings.js';

export interface ResidentStats { triangles: number; resources: number; geometries: number; textures: number }
export const emptyResidentStats = (): ResidentStats => ({ triangles: 0, resources: 0, geometries: 0, textures: 0 });
export const addResidentStats = (usage: ResidentStats, stats: ResidentStats) => { for (const key of ['triangles', 'resources', 'geometries', 'textures'] as const) usage[key] += stats[key]; };
export function chunkTarget(chunk: ManifestChunk, distance: number | null, settings: ReturnType<typeof governanceSettings>, previousActive: boolean | undefined, pinned: boolean, manual: boolean, selected: boolean) {
    const stream = settings.chunkStreaming, active = pinned || manual || selected || !stream.enabled || distance === null || (distance <= stream.preloadDistance ? true : distance >= stream.releaseDistance ? false : previousActive !== false);
    const resident = active || !stream.enabled || distance === null || distance <= stream.prefetchDistance;
    return { active, resident, priority: (distance ?? 999999) + (active ? 0 : 100000) - (selected ? 4000 : 0) - (pinned ? 3000 : 0) - (manual ? 2000 : 0), key: chunk.key };
}
export function fitsResidentBudget(settings: ReturnType<typeof governanceSettings>, usage: ResidentStats, candidate: ResidentStats) {
    const stream = settings.chunkStreaming;
    return !stream.prefetchBudgetEnabled || (usage.triangles + candidate.triangles <= stream.maxResidentTriangles && usage.resources + candidate.resources <= stream.maxResidentResources && usage.geometries + candidate.geometries <= stream.maxResidentGeometries && usage.textures + candidate.textures <= stream.maxResidentTextures);
}
