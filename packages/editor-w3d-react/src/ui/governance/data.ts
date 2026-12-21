import { asRecord, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import { modelGovernance } from '../../runtime/governance/config.js';
import { governanceDimensions, governanceSettings, governanceState } from '../../runtime/governance/settings.js';
import type { ModelGovernanceState } from '../../runtime/governance/models.js';
import type { ManifestChunkState } from '../../runtime/governance/streaming/controller.js';
import { governanceDistance } from '../../runtime/governance/config.js';

export interface GovernanceModelRow { key: string; id: string; name: string; component?: W3DComponent; diagnostic?: ModelGovernanceState; organization: { zone: string; floor: string; chunk: string }; suggestions: GovernanceSuggestion[]; sourceChunk: string; prefetched: boolean }
export function governanceModelRows(project: W3DProject, models: Record<string, ModelGovernanceState>, chunks: Record<string, ManifestChunkState>): GovernanceModelRow[] {
    const state = governanceState(project), settings = governanceSettings(state.settings), groups = asRecord(state.groupActivation);
    const authored: GovernanceModelRow[] = project.components.filter(item => item.type === 'ModelLoader').map(component => ({ key: 'component:' + component.id, id: component.id, name: component.name, component, diagnostic: models[component.id], organization: modelGovernance(component.config.largeScene).organization, suggestions: models[component.id] ? governanceSuggestions(component, models[component.id], settings.thresholds) : [], sourceChunk: '', prefetched: false }));
    const manifest: GovernanceModelRow[] = Object.values(chunks).flatMap(chunk => chunk.resources.filter(resource => resource.source === 'manifest').map(resource => {
        const hiddenByOrganization = governanceDimensions.filter(key => resource.organization[key] && asRecord(groups[key])[resource.organization[key]] === false), flags: string[] = [], details = resource.details;
        if (settings.diagnosticsEnabled) {
            if (resource.stats.triangles >= settings.thresholds.modelTrianglesWarning) flags.push('三角面 ' + resource.stats.triangles.toLocaleString('zh-CN'));
            if (details.meshCount >= settings.thresholds.modelMeshesWarning) flags.push('Mesh ' + details.meshCount);
            if (resource.distance !== null && resource.distance >= settings.thresholds.modelDistanceWarning) flags.push('距离 ' + governanceDistance(resource.distance));
            if (resource.state === 'unloaded') flags.push('已按分块释放');
        }
        if (resource.error) flags.push(resource.error);
        return { key: resource.key, id: resource.id, name: resource.name, organization: resource.organization, suggestions: [], sourceChunk: chunk.key, prefetched: chunk.prefetched && resource.state === 'loaded', diagnostic: { id: resource.id, distance: resource.distance, distanceText: governanceDistance(resource.distance), bounds: details.boundsMaxDim || null, boundsCenter: details.center, vertices: details.vertices, triangles: resource.stats.triangles, meshCount: details.meshCount, activeMeshCount: details.activeMeshCount, visible: details.visible, culled: false, level: 'high' as const, hiddenByOrganization, loadState: resource.state, governanceEnabled: true, streamingPending: false, riskFlags: flags } };
    }));
    return [...authored, ...manifest].sort((a, b) => (b.diagnostic?.triangles || 0) - (a.diagnostic?.triangles || 0) || (b.diagnostic?.meshCount || 0) - (a.diagnostic?.meshCount || 0));
}

export interface GovernanceSuggestion { id: string; label: string; patch: Config }
export function governanceSuggestions(component: W3DComponent, state: ModelGovernanceState, thresholds: ReturnType<typeof governanceSettings>['thresholds']): GovernanceSuggestion[] {
    const config = modelGovernance(component.config.largeScene), suggestions: GovernanceSuggestion[] = [];
    if (state.riskFlags.length && !config.enabled) suggestions.push({ id: 'enable-governance', label: '启用治理', patch: { enabled: true } });
    if ((Number(state.triangles) >= thresholds.modelTrianglesWarning || state.meshCount >= thresholds.modelMeshesWarning) && !config.lod.enabled) {
        const farDistance = config.distanceCulling.maxVisibleDistance > 0 ? Math.max(260, Math.round(config.distanceCulling.maxVisibleDistance * .65)) : state.distance !== null ? Math.max(260, Math.round(state.distance * .8)) : 560, midDistance = Math.max(120, Math.round(farDistance * .5));
        suggestions.push({ id: 'enable-lod', label: '启用 LOD', patch: { enabled: true, lod: { enabled: true, midDistance, farDistance: Math.max(farDistance, midDistance + 80), mediumMeshRatio: state.meshCount >= 300 ? .02 : .015, lowMeshRatio: state.meshCount >= 600 ? .05 : .04, preserveInteractiveMeshes: true } } });
    }
    if (config.organization.chunk && !config.streaming.enabled) suggestions.push({ id: 'enable-streaming', label: '加入分块流式', patch: { enabled: true, streaming: { enabled: true } } });
    if (state.distance !== null && state.distance >= thresholds.modelDistanceWarning && !config.distanceCulling.enabled) {
        const maxVisibleDistance = Math.min(5000, Math.max(Math.round(Math.max(180, (state.bounds || 20) * 12)), Math.round(Math.max(state.distance * 1.15, thresholds.modelDistanceWarning))));
        suggestions.push({ id: 'enable-distance-culling', label: `启用 ${maxVisibleDistance}m 裁剪`, patch: { enabled: true, distanceCulling: { enabled: true, maxVisibleDistance } } });
    }
    return suggestions.slice(0, 4);
}
export function governanceOrganizations(project: W3DProject, models: Record<string, ModelGovernanceState>, rows?: GovernanceModelRow[]) {
    const groups = asRecord(governanceState(project).groupActivation);
    return governanceDimensions.map(dimension => {
        const counts = new Map<string, { count: number; riskyCount: number }>();
        for (const row of rows || governanceModelRows(project, models, {})) {
            const key = row.organization[dimension]; if (!key) continue;
            const current = counts.get(key) || { count: 0, riskyCount: 0 }; current.count++; if (row.diagnostic?.riskFlags.length) current.riskyCount++; counts.set(key, current);
        }
        return { dimension, label: { zone: '区域', floor: '楼层', chunk: '分块' }[dimension], groups: [...counts].map(([key, info]) => ({ key, ...info, active: asRecord(groups[dimension])[key] !== false })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'zh-CN')) };
    });
}
