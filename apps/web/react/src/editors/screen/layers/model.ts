import { record, type ScreenComponent } from '@w3d/screen-core';
import { normalizeLayerValue } from '../w3d/layer-visibility';

export type LayerFilter = 'hidden' | 'containers' | 'groups';
export type LayerSelection = 'all' | 'current' | number;
export const layerFilters: { key: LayerFilter; label: string }[] = [
    { key: 'hidden', label: '隐藏' }, { key: 'containers', label: '容器' }, { key: 'groups', label: '分组' }
];

export function availableLayerLevels(components: readonly ScreenComponent[]) {
    return [...new Set([0, ...components.map(item => normalizeLayerValue(item.layer))])].sort((a, b) => a - b);
}

export function layerChildren(component: ScreenComponent) {
    return component.groupList || component.childrenList ? [...component.groupList || [], ...component.childrenList || []] : undefined;
}

export function matchesLayer(component: ScreenComponent, query: string): boolean {
    if (!query) return true;
    const title = String(component.chartConfig?.title || component.id).toLowerCase();
    return title.includes(query) || (layerChildren(component) || []).some(child => matchesLayer(child, query));
}

export function layerSections(components: readonly ScreenComponent[], query: string, filters: ReadonlySet<LayerFilter>, current: number, selection: LayerSelection) {
    const sections = new Map<number, { layer: number; all: ScreenComponent[]; items: ScreenComponent[] }>();
    for (const item of [...components].reverse()) {
        const layer = normalizeLayerValue(item.layer), section = sections.get(layer) || { layer, all: [], items: [] };
        if (selection === 'current' && layer !== 0 && layer !== current || typeof selection === 'number' && layer !== selection) continue;
        section.all.push(item); sections.set(layer, section);
        const status = record(item.status);
        if (!matchesLayer(item, query) || filters.has('hidden') && !status.hide && !status.editorHide ||
            filters.has('containers') && !item.isContainer && !item.childrenList || filters.has('groups') && !item.isGroup && !item.groupList) continue;
        section.items.push(item);
    }
    return [...sections.values()].filter(section => section.items.length).sort((a, b) => a.layer - b.layer);
}

export function layerStatus(items: readonly ScreenComponent[], field: 'hide' | 'editorHide' | 'lock'): boolean | 'mixed' {
    const count = items.filter(item => Boolean(record(item.status)[field])).length;
    return count === 0 ? false : count === items.length ? true : 'mixed';
}
