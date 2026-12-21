import { asRecord, type Config } from '../../../core/index.js';

export const normalizeModelProgress = (value: unknown): number => { const number = Number(value); return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0; };
export const modelDimension = (value: unknown): number | '--' => { const number = Number(value); return Number.isFinite(number) ? Math.round(number * 1000) / 1000 : '--'; };
export function modelBoundsSummary(bounds: unknown): { size: string; max: number | '--' } {
    const value = asRecord(bounds), size = value.size;
    return { size: Array.isArray(size) && size.length >= 3 ? size.slice(0, 3).map(modelDimension).join(' × ') : '--', max: modelDimension(value.maxDim) };
}
const performanceHints: Record<string, string> = {
    animations: '模型包含动画，已跳过批处理折叠，仅保留安全的轻量材质优化。',
    'bim-binding': '检测到 BIM 绑定，仍保留原 Mesh 代理用于名称和映射关系。',
    'mesh-config': '检测到逐 Mesh 配置，仍保留原 Mesh 代理用于单 Mesh 编辑能力。',
    'no-batchable-mesh': '当前模型没有满足静态、单材质、几何属性兼容条件的 Mesh。'
};
function performanceResult(value: Config): string {
    if (!value.enabled) return '未启用';
    if (value.skippedReason === 'animations') return '模型含动画，跳过批处理';
    if (value.strategy === 'merged-textured-materials') return `${value.batchedMeshCount || 1} 分区 / 估算 ${value.drawCallEstimate || 0} draw calls / ${value.batchedInstanceCount || 0} 源 Mesh`;
    if (value.strategy === 'merged-single-material') return `1 Mesh / 1 draw call / ${value.sourceMaterialCount || 0} 源材质 / ${value.batchedInstanceCount || 0} 源 Mesh`;
    if (value.strategy === 'merged-multi-material') return `1 Mesh / ${value.drawCallEstimate || 0} 材质 draw calls / ${value.batchedInstanceCount || 0} 源 Mesh`;
    if (value.strategy === 'batched') return `${value.batchedMeshCount || 0} 批 / ${value.batchedInstanceCount || 0} 实例 / 估算 ${value.drawCallEstimate || 0} draw calls`;
    if (value.skippedReason === 'no-batchable-mesh') return '未发现可批处理 Mesh';
    if (!value.instancedGroupCount) return '未发现可优化组';
    return `${value.instancedGroupCount} 组 / ${value.optimizedMeshCount} 个源 Mesh`;
}
export function modelPerformanceSummary(value: Config, count: number): { meshes: string; result: string; hint: string } {
    return { meshes: value.enabled ? `${value.meshCountBefore || 0} -> ${value.meshCountAfter || 0}` : `${count} 个 Mesh`, result: performanceResult(value), hint: performanceHints[String(value.skippedReason || '')] || '' };
}
export function modelMeshPatch(config: Config, name: string, transform: Config, material: Config): Config {
    const materials = asRecord(config.material), meshes = asRecord(config.mesh), materialName = 'mat_' + name;
    return { material: { ...materials, [materialName]: { ...asRecord(materials[materialName]), ...material } }, mesh: { ...meshes, [name]: { ...asRecord(meshes[name]), name, material: materialName, position: transform.position || { x: 0, y: 0, z: 0 }, rotation: transform.rotation || { x: 0, y: 0, z: 0 }, scale: transform.scale || { x: 1, y: 1, z: 1 }, visible: transform.visible !== false } } };
}
