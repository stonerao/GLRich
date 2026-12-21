import type { Component } from '@w3d/engine';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import { vector3, type W3DComponent, type W3DProject } from '../../../core/index.js';
import { referencedModelIds } from '../../../core/references.js';
import { modelGovernance } from '../config.js';
import { governanceState } from '../settings.js';
import { manifestResourceId, normalizeManifest, type ManifestChunk, type ManifestResource } from '../manifest/data.js';
import { ModelMeasurements } from '../measurements.js';

export interface StreamResource extends ManifestResource { runtimeKey: string; runtimeId: string; component?: W3DComponent }
export interface StreamChunk extends ManifestChunk { resources: StreamResource[]; selected: boolean; referenced: boolean }
export const componentStreamKey = (id: string) => 'component:' + JSON.stringify(id);
export function manifestStreamChunks(project: W3DProject): StreamChunk[] {
    return normalizeManifest(governanceState(project).manifest).chunks.map(chunk => ({ ...chunk, selected: false, referenced: false, resources: chunk.resources.map(resource => ({ ...resource, runtimeKey: 'manifest:' + JSON.stringify([chunk.key, resource.id]), runtimeId: manifestResourceId(chunk.key, resource.id), component: undefined })) }));
}
export function isStreamedModel(component: W3DComponent) { const config = modelGovernance(component.config.largeScene); return component.type === 'ModelLoader' && config.streaming.enabled && Boolean(config.organization.chunk); }
export function createSceneChunkProjection(host: { project(): W3DProject; components(): W3DComponent[]; instance(id: string): Component | undefined; selected(): string | null }) {
    const cache = new Map<string, { key: string; center: number[]; resource: StreamResource }>();
    return { chunks(measurements = new ModelMeasurements()): StreamChunk[] {
        const project = host.project(), components = host.components(), required = referencedModelIds(components), chunks = manifestStreamChunks(project), explicitCenters = new Set(chunks.map(chunk => chunk.key));
        const streamed = components.filter(isStreamedModel), streamedIds = new Set(streamed.map(component => component.id));
        for (const id of cache.keys()) if (!streamedIds.has(id)) cache.delete(id);
        for (const component of streamed) {
            const config = modelGovernance(component.config.largeScene), key = config.organization.chunk, transformKey = JSON.stringify([component.config.url, component.config.position, component.config.rotation, component.config.scale]), cached = cache.get(component.id), prior = cached?.key === transformKey ? cached : undefined;
            const resource: StreamResource = { id: component.id, name: component.name, componentType: 'ModelLoader', resourceUrl: String(component.config.url || ''), pickable: true, bimBinding: {}, organization: config.organization, center: prior?.center || vector3(component.config.position), stats: prior?.resource.stats || { vertices: 0, triangles: 0, meshCount: 0, geometries: 0, textures: 0, boundsMaxDim: 0 }, config: component.config, runtimeKey: componentStreamKey(component.id), runtimeId: component.id, component };
            const instance = host.instance(component.id) as unknown as ModelLoader | undefined;
            if (instance?.model && !instance.isLoading) {
                const model = measurements.read(instance);
                resource.center = model.bounds?.center || resource.center;
                resource.stats = { ...resource.stats, ...model.residentStats(), vertices: model.geometry?.vertices || 0, meshCount: model.meshes.length, boundsMaxDim: model.bounds?.maxDim || 0 };
            }
            cache.set(component.id, { key: transformKey, center: resource.center, resource });
            let chunk = chunks.find(chunk => chunk.key === key);
            if (!chunk) { chunk = { key, label: key, center: resource.center, organization: config.organization, resources: [], selected: false, referenced: false }; chunks.push(chunk); }
            chunk.resources.push(resource); chunk.selected ||= host.selected() === component.id; chunk.referenced ||= required.has(component.id);
        }
        for (const chunk of chunks) if (!explicitCenters.has(chunk.key)) chunk.center = [0, 1, 2].map(index => chunk.resources.reduce((sum, resource) => sum + resource.center[index], 0) / chunk.resources.length);
        return chunks;
    }, dispose() { cache.clear(); } };
}
