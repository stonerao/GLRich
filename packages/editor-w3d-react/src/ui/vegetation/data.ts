import { createComponentMetadata } from '@w3d/components/catalog';
import { asRecord, mergeConfig, type Config } from '../../core/index.js';
export interface TreeRecord { id: string; index: number; position: number[]; scale: number; rotation: number; tint: number; visible: boolean }
export function vegetationDraft(config: Config): Config { return structuredClone(mergeConfig(createComponentMetadata('InstancedVegetation')?.defaultConfig || {}, config)); }
export function hiddenTrees(config: Config, ids: string[], visible: boolean): string[] {
    const hidden = new Set(Array.isArray(config.hiddenIds) ? config.hiddenIds as string[] : []); for (const id of ids) { if (visible) hidden.delete(id); else hidden.add(id); } return [...hidden];
}
export function frozenDistribution(config: Config, rows: TreeRecord[]): Config {
    const previous = Array.isArray(config.instances) ? config.instances as Config[] : [];
    return { distribution: 'instances', instances: rows.map(row => ({ ...asRecord(previous.find(item => item.id === row.id)), id: row.id, position: [...row.position], scale: row.scale, rotation: row.rotation, tint: row.tint })) };
}
export const distributionModes = [{ value: 'generated', label: '确定性生成' }, { value: 'instances', label: '固定逐树分布' }], atlasModes = [{ value: 'bake', label: '由树模型烘焙' }, { value: 'asset', label: '引用已有图集' }];
export const settingsNumbers = [{ key: 'treeHeight', label: '基准树高', min: 0.1 }, { key: 'lod.nearDistance', label: '近景距离', min: 1 }, { key: 'lod.nearLimit', label: '近景数量上限', min: 0, max: 4096, step: 1 }, { key: 'lod.chunkSize', label: '分块尺寸', min: 1 }, { key: 'shadow.opacity', label: '遮蔽透明度', min: 0, max: 1, step: 0.01 }];
export const generationNumbers = [{ key: 'generation.seed', label: '生成种子', min: 0, max: 4294967295, step: 1 }, { key: 'generation.plantDensity', label: '厂内密度', min: 0, max: 1, step: 0.005 }, { key: 'generation.spacing', label: '厂内采样间距', min: 1 }, { key: 'generation.forestSpacing', label: '外围林带间距', min: 1 }];
