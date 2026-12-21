import { cloneComponentTrees } from './clipboard.js';
import { walkComponents } from './serialization.js';
import { record, resizeComponent } from './tree.js';
import type { ScreenComponent, SharedComponentDefinition } from './types.js';

export interface SharedComponentUsage { pageUid: string; pageName: string; instanceId: string }
export interface SharedComponentSummary { id: string; name: string; version: number; usage: SharedComponentUsage[]; previewKeys?: string[] }
export interface SharedComponentPlacement { pageUid: string; replaceId?: string; preserveMembers?: Record<string, string>; x?: number; y?: number }
export type SharedComponentChange =
    | { action: 'create'; pageUid: string; name: string; componentIds: string[] }
    | { action: 'addToPages'; pageUid: string; componentId: string; pageUids: string[] }
    | { action: 'removeFromPage'; pageUid: string; componentId: string; instanceId: string }
    | { action: 'update'; pageUid: string; instanceId: string; changes: Array<{ componentId: string; option?: Record<string, unknown>; styles?: Record<string, unknown> }> }
    | { action: 'place'; componentId: string; placements: SharedComponentPlacement[] };

export function sharedSource(root: ScreenComponent, createId: () => string) {
    const link = root.sharedComponent;
    const nodes = [...walkComponents([root])];
    const sourceIds = new Map(link ? Object.entries(link.members).map(([source, placed]) => [placed, source]) : nodes.map(node => [node.id, node.id]));
    if (nodes.some(node => node !== root && node.sharedComponent)) {
        throw new Error('公共组件内不能包含另一个公共组件引用');
    }
    const [source] = cloneComponentTrees([root], createId, sourceIds);
    delete source.sharedComponent;
    delete source.containerSlot;
    source.attr.x = 0;
    source.attr.y = 0;
    return source;
}

export function placeSharedComponent(definition: SharedComponentDefinition, createId: () => string, previous?: ScreenComponent, retained = previous?.sharedComponent?.members) {
    const members = new Map([...walkComponents([definition.root])].map(source => [source.id,
        (source === definition.root ? previous?.id : retained?.[source.id]) ?? createId()]));
    const [instance] = cloneComponentTrees([definition.root], createId, members);
    instance.sharedComponent = { id: definition.id, members: Object.fromEntries(members) };
    if (previous) {
        const { x, y, w, h, zIndex } = previous.attr;
        resizeComponent(instance, { x, y, w, h });
        if (previous.layoutItem) instance.layoutItem = structuredClone(previous.layoutItem);
        else delete instance.layoutItem;
        if (zIndex !== undefined) instance.attr.zIndex = zIndex;
        for (const field of ['layer', 'parentId', 'containerSlot'] as const) {
            if (Object.hasOwn(previous, field)) instance[field] = previous[field];
            else delete instance[field];
        }
        const status = record(previous.status);
        const localStatus = { ...record(instance.status) };
        for (const field of ['lock', 'hide', 'editorHide']) {
            if (Object.hasOwn(status, field)) localStatus[field] = status[field];
            else delete localStatus[field];
        }
        if (Object.keys(localStatus).length || instance.status) instance.status = localStatus;
        if (typeof instance.parentId === 'string') {
            const parentId = instance.parentId;
            const assignParent = (node: ScreenComponent) => {
                node.parentId = parentId;
                node.groupList?.forEach(assignParent);
            };
            instance.groupList?.forEach(assignParent);
        }
    }
    return instance;
}
