import type { AssetRecord } from '@w3d/contracts';
import { asRecord, type Config } from '../../../core/index.js';
import type { StructureNode } from '../structure/data.js';

export interface BakedMatchRules { suffix: string; prefix: string; replace: string; mode: string }
export interface BakedTarget { name: string; type: 'mesh' | 'group'; applyTargetNames: string[] }
export interface BakedBatchRow {
    assetName: string; assetUrl: string; transformedName: string; matchedTargetName: string | null; matchedTargetType: string; applyTargetNames: string[]; matchedTargetLabel: string; matchedTargetNames: string[]; status: 'matched' | 'overwrite' | 'unmatched' | 'conflict';
}
export const bakedSuffixPresets = ['VRayCompleteMap', '_bake', '_LM', '_lightmap', '_LightMap', '_lighting'];
export const bakedSuffixGroups: Record<string, string[]> = { vray: ['VRayCompleteMap'], common: ['_bake', '_LM', '_lightmap', '_LightMap', '_lighting'] };
export const bakedStatusLabels = { matched: '匹配成功', overwrite: '将覆盖', unmatched: '未匹配', conflict: '冲突' };
export const bakedResultFilters = [{ value: 'all', label: '全部' }, { value: 'applicable', label: '可应用' }, { value: 'unmatched', label: '未匹配' }, { value: 'conflict', label: '冲突' }, { value: 'overwrite', label: '将覆盖' }];
export const bakedRuleList = (value: string): string[] => value.split(',').map(item => item.trim()).filter(Boolean);
export const appendBakedSuffix = (value: string, suffixes: string[]): string => [...new Set([...bakedRuleList(value), ...suffixes])].join(',');
export function transformBakedAssetName(name: string, rules: BakedMatchRules): string {
    let result = name.replace(/\.[^.]+$/, '');
    for (const prefix of bakedRuleList(rules.prefix)) if (result.toLowerCase().startsWith(prefix.toLowerCase())) result = result.slice(prefix.length);
    for (const suffix of bakedRuleList(rules.suffix)) if (result.toLowerCase().endsWith(suffix.toLowerCase())) result = result.slice(0, result.length - suffix.length);
    for (const line of rules.replace.split(/\r?\n/).map(item => item.trim()).filter(Boolean)) {
        const parts = line.split('=>'), from = parts[0].trim();
        if (parts.length > 1 && from) result = result.split(from).join(parts.slice(1).join('=>').trim());
    }
    return result.trim();
}
export function bakedTargets(nodes: StructureNode[]): BakedTarget[] {
    const descendants = (node: StructureNode): string[] => node.children.flatMap(child => [...(child.isMesh && child.name ? [child.name] : []), ...descendants(child)]);
    return nodes.flatMap(node => {
        const names = descendants(node);
        return [...(node.isMesh && node.name ? [{ name: node.name, type: 'mesh' as const, applyTargetNames: [node.name] }] : node.type === 'Group' && node.name && names.length ? [{ name: node.name, type: 'group' as const, applyTargetNames: names }] : []), ...bakedTargets(node.children)];
    });
}
export function previewBakedBatch(assets: AssetRecord[], nodes: StructureNode[], config: Config, rules: BakedMatchRules): BakedBatchRow[] {
    const targets = bakedTargets(nodes), mapping = asRecord(config.textureMapping), normalize = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');
    const label = (target: BakedTarget) => target.type === 'group' ? `[Group→${target.applyTargetNames.length} Mesh] ${target.name}` : `[Mesh] ${target.name}`;
    return assets.map(asset => {
        const assetName = asset.fileName || asset.name || asset.url || '', transformedName = transformBakedAssetName(assetName, rules);
        const candidates = transformedName ? targets.filter(target => rules.mode === 'exact' ? target.name === transformedName : rules.mode === 'case-insensitive' ? target.name.toLowerCase() === transformedName.toLowerCase() : normalize(target.name) === normalize(transformedName)) : [];
        const matches = [...candidates.filter(target => target.type === 'mesh'), ...candidates.filter(target => target.type === 'group')];
        const found = matches.length === 1 ? matches[0] : null;
        return { assetName, assetUrl: asset.url || '', transformedName, matchedTargetName: found?.name || null, matchedTargetType: found?.type || '', applyTargetNames: found?.applyTargetNames || [], matchedTargetLabel: found ? label(found) : '', matchedTargetNames: found ? [] : matches.map(label), status: matches.length > 1 ? 'conflict' : found ? found.applyTargetNames.some(name => mapping[name]) ? 'overwrite' : 'matched' : 'unmatched' };
    });
}
export function applyBakedBatch(mapping: Config, rows: BakedBatchRow[]): { mapping: Config; meshes: number; groups: number } {
    const result = { mapping: { ...mapping }, meshes: 0, groups: 0 };
    for (const row of rows) if (['matched', 'overwrite'].includes(row.status) && row.applyTargetNames.length && row.assetUrl) {
        for (const name of row.applyTargetNames) { result.mapping[name] = row.assetUrl; result.meshes++; }
        if (row.matchedTargetType === 'group') result.groups++;
    }
    return result;
}
