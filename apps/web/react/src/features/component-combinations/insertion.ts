import { createCombinationGroup as buildCombinationGroup, record, type ContainerViewport, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import type { ComponentCombination } from './api';
import { normalizeDefinition } from './model';
import { centerLibraryComponent } from '../../editors/screen/library/placement';

export const COMBINATION_DRAG_TYPE = 'application/x-mogl-component-combination';
export function parseCombinationDrag(value: string): ComponentCombination {
    const input = record(JSON.parse(value));
    if (typeof input.id !== 'string' || typeof input.name !== 'string' || input.status !== 'published' || !Array.isArray(record(input.definition).components)) throw Error('组件组合拖放内容无效，请重新拖动');
    return { ...input, definition: normalizeDefinition(input.definition) } as unknown as ComponentCombination;
}
export function createCombinationGroup(source: ComponentCombination, document: ScreenDocument, position?: { x: number; y: number }): ScreenComponent {
    return buildCombinationGroup(source, document, () => crypto.randomUUID(), position);
}
export function insertCombination(session: ScreenSession, source: ComponentCombination, position?: { x: number; y: number }, placement?: { centerAtPoint?: boolean; parentId?: string; viewports?: ReadonlyMap<string, ContainerViewport> }) {
    const group = createCombinationGroup(source, session.getSnapshot().document, position);
    if (position === undefined) centerLibraryComponent(group, session.getSnapshot().document);
    else if (placement?.centerAtPoint) { group.attr.x = Math.round(position.x - group.attr.w / 2); group.attr.y = Math.round(position.y - group.attr.h / 2); }
    session.addComponent(group, { label: '插入组件组合' }, placement?.parentId, placement?.viewports); session.select([group.id]);
    return group.id;
}
