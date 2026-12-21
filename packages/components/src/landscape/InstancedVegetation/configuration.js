import { createDefaultConfig } from '../../catalog/defaults/InstancedVegetation.js';

const vector = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite);
export function validateInstances(instances) {
    if (!Array.isArray(instances)) throw new Error('植被分布必须为数组');
    const ids = new Set();
    return instances.map((point, index) => {
        const id = point.id ?? `tree:${index}`;
        if (typeof id !== 'string' || !id || ids.has(id)) throw new Error('树木 ID 必须存在且不可重复');
        ids.add(id);
        const result = { id, position: point.position, scale: point.scale ?? 1, rotation: point.rotation ?? 0, tint: point.tint ?? 1 };
        if (!vector(result.position, 3) || !Number.isFinite(result.scale) || result.scale <= 0 || !Number.isFinite(result.rotation) || !Number.isFinite(result.tint) || result.tint < 0) throw new Error(`树木变换无效: ${id}`);
        return { ...result, position: [...result.position] };
    });
}

export function configuration(value) {
    const defaults = createDefaultConfig(), result = { ...defaults, ...value };
    for (const key of ['generation', 'lod', 'atlas', 'shadow', 'terrain']) result[key] = { ...defaults[key], ...value[key] };
    if (!['generated', 'instances'].includes(result.distribution)) throw new Error('植被分布模式无效');
    if (!['bake', 'asset'].includes(result.atlas.mode) || !['linear', 'srgb'].includes(result.atlas.colorSpace)) throw new Error('树冠图集模式无效');
    if (!Number.isInteger(result.renderLayer) || result.renderLayer < 0 || result.renderLayer > 31) throw new Error('渲染层必须为 0—31');
    const g = result.generation, t = result.terrain, l = result.lod;
    for (const item of [result.treeHeight, g.spacing, g.forestSpacing, l.chunkSize, l.nearDistance, t.width, t.depth, t.riseDistance]) if (!Number.isFinite(item) || item <= 0) throw new Error('树高、间距、LOD 与地形尺寸必须为有效正数');
    for (const item of [g.clearance, g.margin, g.jitter, g.forestJitter, g.plantDensity, g.outerDensity, g.outerVariation, g.forestDensity, g.forestVariation, l.updateDistance, result.shadow.opacity, result.shadow.scale, t.flatX, t.flatZ]) if (!Number.isFinite(item) || item < 0) throw new Error('密度、阴影和边距必须为有效非负数');
    if (!Number.isFinite(t.baseY) || !vector(result.shadow.offset, 3)) throw new Error('地面或阴影位置无效');
    for (const [item, min, max] of [[g.seed, 0, 4294967295], [g.maskResolution, 16, 8192], [l.nearLimit, 0, 4096], [result.atlas.tileSize, 16, 4096], [result.atlas.samples, 0, 8], [t.segments, 1, 512]]) if (!Number.isInteger(item) || item < min || item > max) throw new Error('采样分辨率、种子或 LOD 数量超出范围');
    for (const range of [g.scale, g.forestScale, g.tint]) if (!vector(range, 2) || range[0] <= 0 || range[1] < range[0]) throw new Error('树木缩放与色调范围无效');
    for (const range of [g.plantBounds, g.forestBounds]) if (!vector(range, 4) || range[1] <= range[0] || range[3] <= range[2]) throw new Error('林带范围无效');
    if (!Array.isArray(g.exclusions) || !g.exclusions.every(item => vector(item.position, 2) && Number.isFinite(item.radius) && item.radius >= 0)) throw new Error('排除区域无效');
    new RegExp(g.grassPattern);
    result.instances = validateInstances(result.instances);
    if (!Array.isArray(result.hiddenIds) || !result.hiddenIds.every(id => typeof id === 'string')) throw new Error('隐藏树木 ID 必须为字符串数组');
    return JSON.parse(JSON.stringify(result));
}
