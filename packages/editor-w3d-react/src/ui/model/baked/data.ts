import { asRecord, type Config } from '../../../core/index.js';
import type { StructureNode } from '../structure/data.js';
import type { Object3D } from 'three';

export const bakedDefaults: Config = { enabled: true, textureMapping: {}, mode: 'bake', intensity: 3.5, exponent: 1, colorSpace: 'srgb', tone: { scale: 2.25, saturation: 0.12, strength: 0.86 }, autoApply: true, disableInEditor: false, channel: 1, flipY: false, IndependentMaterial: true, applyChunkSize: 48 };
export function bakedDraft(value: unknown): Config {
    const raw = asRecord(value), result = { ...raw };
    for (const [key, fallback] of Object.entries(bakedDefaults)) result[key] = raw[key] ?? fallback;
    result.tone = { ...asRecord(bakedDefaults.tone), ...asRecord(raw.tone) };
    result.textureMapping = { ...asRecord(raw.textureMapping) };
    return result;
}
export function bakedConfig(value: Config): Config {
    return { ...value, textureMapping: { ...asRecord(value.textureMapping) }, tone: { ...asRecord(value.tone) }, applyChunkSize: Math.max(8, Number(value.applyChunkSize) || 48) };
}
export interface BakedInstance {
    getModelStructureTree?(): StructureNode[];
    getMaterialStatus(): Config;
    isLoading?: boolean;
    model?: Object3D | null;
    componentScene?: Object3D;
}
export function bakedMeshTree(instance: BakedInstance | null): StructureNode[] {
    if (!instance) return [];
    const tree = instance.getModelStructureTree?.();
    if (tree?.length) return tree;
    const build = (object: Object3D, parent = ''): StructureNode[] => {
        if (object.userData.__w3dPerformanceBatchMesh === true || !object.name || object.name.startsWith('Unnamed')) return [];
        const id = parent ? parent + '/' + object.name : object.name, isMesh = Boolean((object as Object3D & { isMesh?: boolean }).isMesh || object.userData.__w3dPerformanceBatchProxy !== undefined), children = object.children.flatMap(child => build(child, id));
        return [{ id, name: object.name, type: object.type, isMesh, children, meshNames: [...(isMesh ? [object.name] : []), ...children.flatMap(child => child.meshNames)] }];
    };
    return (instance.model ? [instance.model] : instance.componentScene?.children || []).flatMap(object => build(object));
}
export const recommendedBakedChunk = (count: number) => count >= 1500 ? 24 : count >= 800 ? 32 : count >= 300 ? 40 : 48;
