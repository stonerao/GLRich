import { walkComponents } from './serialization.js';
import { locateComponents, record, resizeComponent, selectionRoots, type ContainerViewport } from './tree.js';
import type { ScreenComponent, ScreenDocument } from './types.js';
import { reparentComponents } from './operations.js';
import { remapClonedReferences, templatePanelOwner, templateScreenType } from './references.js';
import { remapClonedBlueprint } from '../events/blueprint/clone.js';

export interface ScreenClipboard { schemaVersion: 'mogl.screen-clipboard/v1'; components: ScreenComponent[] }
export interface PasteOptions { x?: number; y?: number; parentId?: string; insertAfterId?: string; targetLayer?: number; preserveLock?: boolean; numberTitles?: boolean }

function attachedTemplatePanels(document: ScreenDocument, roots: ScreenComponent[]) {
    const screens = new Map<string, string>();
    const collectScreens = (components: ScreenComponent[]) => {
        for (const component of walkComponents(components)) {
            const type = templateScreenType(component);
            if (type) screens.set(component.id, type);
        }
    };
    collectScreens(roots);
    if (!screens.size) return [];

    const byScreen = new Map<string, { type: string; panel: ScreenComponent }[]>();
    for (const panel of walkComponents(document.componentList)) {
        const owner = templatePanelOwner(panel);
        if (!owner) continue;
        const group = byScreen.get(owner.screenId) ?? [];
        group.push({ type: owner.screenType, panel });
        byScreen.set(owner.screenId, group);
    }
    const attached: string[] = [];
    // 子模块里也可能包含画布。遍历期间新增的画布在同一 Map 中继续处理。
    for (const [id, type] of screens) {
        for (const item of byScreen.get(id) ?? []) {
            if (item.type !== type) continue;
            attached.push(item.panel.id);
            collectScreens([item.panel]);
        }
    }
    return attached;
}

export function copyComponents(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>): ScreenClipboard {
    const roots = selectionRoots(document, ids, viewports);
    const attached = attachedTemplatePanels(document, roots.map(location => location.component));
    const selected = attached.length ? selectionRoots(document, [...ids, ...attached], viewports) : roots;
    return { schemaVersion: 'mogl.screen-clipboard/v1', components: selected.map(location => {
        const component = structuredClone(location.component);
        resizeComponent(component, location.world);
        delete component.parentId; delete component.containerSlot;
        return component;
    }) };
}
export function cloneComponentTrees(source: readonly ScreenComponent[], createId: () => string, retainedIds?: ReadonlyMap<string, string>) {
    const clones = structuredClone(source) as ScreenComponent[];
    const ids = new Map<string, string>();
    for (const node of walkComponents(clones)) ids.set(node.id, retainedIds?.get(node.id) ?? createId());
    function visit(component: ScreenComponent, containerId?: string) {
        component.id = ids.get(component.id)!;
        if (containerId) component.parentId = containerId; else delete component.parentId;
        remapClonedReferences(component, ids);
        const block = record(component.block);
        if (block.schemaVersion === 'glrich.component-block/v1') {
            const remap = (targets: unknown) => {
                if (Array.isArray(targets)) for (const target of targets) {
                    const data = record(target);
                    if (typeof data.componentId === 'string' && ids.has(data.componentId)) data.componentId = ids.get(data.componentId);
                }
            };
            for (const field of ['parameters', 'channels']) if (Array.isArray(block[field])) for (const item of block[field]) remap(record(item).targets);
            remap(block.events);
        }
        remapClonedBlueprint(component, ids);
        const shared = component.sharedComponent;
        if (shared) shared.members = Object.fromEntries(Object.entries(shared.members).map(([source, placed]) => [source, ids.get(placed) ?? placed]));
        component.groupList?.forEach(child => visit(child, containerId));
        component.childrenList?.forEach(child => visit(child, component.id));
    }
    clones.forEach(component => visit(component));
    return clones;
}
function numberPastedTitles(document: ScreenDocument, clones: ScreenComponent[]) {
    const titles = new Set<string>(), counts = new Map<string, number>();
    const typeKey = (component: ScreenComponent) => String(component.chartConfig?.chartKey || component.chartConfig?.key || component.key || component.chartConfig?.title || '');
    for (const component of walkComponents(document.componentList)) {
        const title = component.chartConfig?.title, key = typeKey(component);
        if (title) titles.add(title);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const linked = new Set<ScreenComponent>();
    for (const root of walkComponents(clones)) {
        if (root.sharedComponent) for (const node of walkComponents([root])) linked.add(node);
    }
    for (const component of walkComponents(clones)) {
        const title = component.chartConfig?.title;
        if (!title || component.isGroup || linked.has(component)) continue;
        const prefix = title.replace(/\d+$/, '') || title, key = typeKey(component);
        let number = (counts.get(key) || 0) + 1;
        while (titles.has(prefix + number)) number++;
        component.chartConfig!.title = prefix + number; titles.add(component.chartConfig!.title);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
}
export function pasteComponents(document: ScreenDocument, clipboard: ScreenClipboard, createId: () => string, options: PasteOptions = {}, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const target = options.parentId ? locateComponents(document, viewports).find(item => item.component.id === options.parentId) : undefined;
    if (options.parentId && !target?.component.childrenList) throw new Error('目标容器不存在');
    const insertAfter = options.insertAfterId === undefined ? document.componentList.length - 1 : document.componentList.findIndex(item => item.id === options.insertAfterId);
    if (options.insertAfterId !== undefined && insertAfter < 0) throw new Error('复制来源已变化，请重新操作');
    const clones = cloneComponentTrees(clipboard.components, createId);
    if (options.numberTitles) numberPastedTitles(document, clones);
    const ids = new Set<string>();
    for (const item of walkComponents([...document.componentList, ...clones])) {
        if (ids.has(item.id)) throw new Error('组件 ID 已存在：' + item.id);
        ids.add(item.id);
    }
    for (const component of clones) {
        component.attr.x += options.x ?? 20; component.attr.y += options.y ?? 20;
        if (!options.preserveLock) component.status = { ...record(component.status), lock: false };
    }
    if (options.targetLayer !== undefined) for (const component of walkComponents(clones)) component.layer = options.targetLayer;
    document.componentList.splice(insertAfter + 1, 0, ...clones);
    if (target) {
        const pastedIds = clones.map(item => item.id);
        // 复制内容以画布坐标保存，移入容器时只换坐标系，不修改子树内部的相对位置。
        reparentComponents(document, pastedIds, target.component.id, viewports);
    }
    return clones.map(component => component.id);
}
