import type { ComponentCombination } from '../../../features/component-combinations/api';
import { componentCatalog, walkComponents, type ComponentMetadata as ConfigType } from '@w3d/screen-core';
import type { ComponentCapability } from '@w3d/contracts/schemas';
import { declarationSearchText, libraryDeclarations } from './manifest';
type ComponentCatalogEntry = {
    metadata: ConfigType;
    capability?: ComponentCapability;
};
const publicComponentEntries = componentCatalog.entries.filter(entry => entry.visibility === 'public') as unknown as ComponentCatalogEntry[];
export interface LibraryCombinationItem {
    __componentCombination: true;
    id: string;
    key: string;
    chartKey: string;
    title: string;
    disabled?: boolean;
    image?: string;
    combination: ComponentCombination;
}
export type LibraryItem = ConfigType | LibraryCombinationItem;
export type LibraryCollection = 'all' | 'recent';
const entries = new Map(publicComponentEntries.map(entry => [entry.metadata.key, entry]));
const unique = <T>(values: T[]) => [...new Set(values)];
export const isLibraryCombination = (item: LibraryItem): item is LibraryCombinationItem => '__componentCombination' in item && item.__componentCombination === true;
export const libraryItemKey = (item: LibraryItem) => isLibraryCombination(item)
    ? `combination:${item.id}` : `component:${item.key}`;
export function describeLibraryItem(item: LibraryItem) {
    const combination = isLibraryCombination(item);
    const declarations = libraryDeclarations(item);
    const types = unique(combination ? [...walkComponents(item.combination.definition.components)].map(component => String(component.key || component.chartConfig?.key || '')) : [item.key]);
    const found = types.map(type => entries.get(type)).filter((entry): entry is ComponentCatalogEntry => !!entry);
    const capabilities = found.flatMap(entry => entry.capability ? [entry.capability] : []);
    const purpose = combination ? item.combination.description || '已发布的组件组合，可整体添加后逐项编辑。' : capabilities[0]?.purpose || '基础组件，可添加到页面并通过属性面板配置。';
    return {
        purpose,
        searchText: [item.title, item.key, item.chartKey, purpose, 'categoryName' in item ? String(item.categoryName || '') : '', 'description' in item ? String(item.description || '') : '', ...capabilities.flatMap(capability => capability.keywords), ...declarationSearchText(declarations)].join(' ').toLowerCase()
    };
}
