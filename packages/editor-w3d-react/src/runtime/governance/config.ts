import { asRecord, type Config } from '../../core/index.js';

const positive = (value: unknown, fallback: number) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const ratio = (value: unknown, fallback: number) => Math.min(1, Math.max(0.001, positive(value, fallback)));
export function modelGovernance(value: unknown) {
    const raw = asRecord(value), organization = asRecord(raw.organization), culling = asRecord(raw.distanceCulling), lod = asRecord(raw.lod), thresholds = asRecord(raw.thresholds);
    return { enabled: Boolean(raw.enabled), organization: { zone: String(organization.zone || '').trim(), floor: String(organization.floor || '').trim(), chunk: String(organization.chunk || '').trim() }, distanceCulling: { enabled: Boolean(culling.enabled), maxVisibleDistance: positive(culling.maxVisibleDistance, 800) }, lod: { enabled: Boolean(lod.enabled), midDistance: positive(lod.midDistance, 280), farDistance: positive(lod.farDistance, 560), mediumMeshRatio: ratio(lod.mediumMeshRatio, 0.015), lowMeshRatio: ratio(lod.lowMeshRatio, 0.04), preserveInteractiveMeshes: lod.preserveInteractiveMeshes !== false }, streaming: { enabled: Boolean(asRecord(raw.streaming).enabled) }, thresholds: { trianglesWarning: Number(thresholds.trianglesWarning) || 0, meshesWarning: Number(thresholds.meshesWarning) || 0 } };
}
export function governanceLod(config: ReturnType<typeof modelGovernance>, distance: number | null): 'high' | 'medium' | 'low' {
    if (!config.enabled || !config.lod.enabled || distance === null || !Number.isFinite(distance)) return 'high';
    return distance >= Math.max(config.lod.farDistance, config.lod.midDistance + 20) ? 'low' : distance >= config.lod.midDistance ? 'medium' : 'high';
}
export function governanceNumber(path: string, value: number): number | undefined { return Number.isFinite(value) && value > 0 ? path.includes('MeshRatio') ? Number(value.toFixed(3)) : Math.round(value) : undefined; }
export const governanceDistance = (value: number | null): string => value === null || !Number.isFinite(value) ? '-' : value >= 1000 ? (value / 1000).toFixed(2) + ' km' : value.toFixed(1) + ' m';
export function governanceGroups(project: Config): Config { return asRecord(asRecord(asRecord(project.ui).largeSceneGovernance).groupActivation); }
