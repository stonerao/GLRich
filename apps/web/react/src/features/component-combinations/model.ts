import { stableCombinationJson } from '@w3d/agent-react/artifacts/combination/json';
export { stableCombinationJson };
import { cloneComponentTrees, createEmptyDocument, record, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { sha256Text } from '@w3d/agent-react/core/hash';
import type { CombinationDefinition } from './api';
import { withoutDraftBiSourceFromComponents } from '../../editors/screen/charts/analysis/query/draft-source';

const finite = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
export function normalizeDefinition(value: unknown): CombinationDefinition {
    const source = record(value), bounds = record(source.bounds);
    return { ...source, editorType: 'chart', insertMode: String(source.insertMode || 'group'),
        bounds: { x: finite(bounds.x), y: finite(bounds.y), w: finite(bounds.w), h: finite(bounds.h) },
        components: Array.isArray(source.components) ? withoutDraftBiSourceFromComponents(source.components) as CombinationDefinition['components'] : [] };
}
export const emptyDefinition = (): CombinationDefinition => ({ editorType: 'chart', insertMode: 'group', bounds: { x: 0, y: 0, w: 800, h: 480 }, components: [] });
export function definitionFromSelection(components: ScreenComponent[]): CombinationDefinition | null {
    if (!components.length) return null;
    const { min, max } = Math;
    const left = min(...components.map(item => item.attr.x)), top = min(...components.map(item => item.attr.y));
    const right = max(...components.map(item => item.attr.x + item.attr.w)), bottom = max(...components.map(item => item.attr.y + item.attr.h));
    const copies = cloneComponentTrees(components, () => crypto.randomUUID());
    for (const item of copies) {
        item.attr.x -= left;
        item.attr.y -= top;
    }
    return normalizeDefinition({ bounds: { x: 0, y: 0, w: right - left, h: bottom - top }, components: copies });
}
export function combinationDocument(definition: CombinationDefinition, name = ''): ScreenDocument {
    return { ...createEmptyDocument({ width: Math.max(1, definition.bounds.w), height: Math.max(1, definition.bounds.h), name }), componentList: structuredClone(definition.components) };
}
export function definitionFromDocument(base: CombinationDefinition, document: ScreenDocument): CombinationDefinition {
    const width = Number(document.editCanvasConfig.width), height = Number(document.editCanvasConfig.height);
    return { ...base, bounds: { ...base.bounds,
        w: width === Math.max(1, base.bounds.w) ? base.bounds.w : width,
        h: height === Math.max(1, base.bounds.h) ? base.bounds.h : height }, components: withoutDraftBiSourceFromComponents(document.componentList) as CombinationDefinition['components'] };
}
// 组合接口的排序规则与源码组件不同，须与后端 expectedDefinitionHash 保持一致。
export const hashCombinationDefinition = (value: unknown) => sha256Text(stableCombinationJson(normalizeDefinition(value)));
