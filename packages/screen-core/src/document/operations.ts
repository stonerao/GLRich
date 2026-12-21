import { assignContainerSlot, containerChildInsets, editableGeometry, editableSelection, isAutoLayoutChild, isLocked, locateComponents, record, resizeComponent, selectionBounds, selectionRoots, type ContainerViewport, type Rect } from './tree.js';
import type { DataRecord, ScreenComponent, ScreenDocument } from './types.js';
import { walkComponents } from './serialization.js';
import { applyContainerLayout, childLayout, effectivePosition, initializeFlowSize, setLayoutPosition } from './layout.js';

export function insertComponent(document: ScreenDocument, component: ScreenComponent, parentId?: string, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const existing = new Set([...walkComponents(document.componentList)].map(item => item.id));
    for (const item of walkComponents([component])) {
        if (existing.has(item.id)) throw new Error('组件 ID 已存在：' + item.id);
        existing.add(item.id);
    }
    const item = structuredClone(component);
    const parent = parentId ? [...walkComponents(document.componentList)].find(target => target.id === parentId) : undefined;
    if (effectivePosition(item, childLayout(document.editCanvasConfig, parent)) === 'flow' && !item.layoutItem) initializeFlowSize(item);
    document.componentList.push(item);
    if (parentId !== undefined) reparentComponents(document, [component.id], parentId, viewports);
}
export function pruneComponentOverrides(document: ScreenDocument, removed: ReadonlySet<string>) {
    const profiles = document.editCanvasConfig.responsiveProfiles;
    if (Array.isArray(profiles)) for (const profile of profiles) {
        const overrides = record(record(profile).componentOverrides);
        for (const id of removed) delete overrides[id];
    }
}
export function containsLockedComponent(component: ScreenComponent) {
    return [...walkComponents([component])].some(item => record(item.status).lock === true);
}

export function removeComponentTrees(document: ScreenDocument, ids: readonly string[]) {
    if (editableSelection(document, ids).some(({ component }) => containsLockedComponent(component))) {
        throw new Error('选中对象包含锁定组件，请先解锁');
    }
    const before = [...walkComponents(document.componentList)].map(component => component.id), selected = new Set(ids);
    function remove(list: ScreenComponent[]): ScreenComponent[] {
        return list.filter(item => !selected.has(item.id)).map(item => {
            if (item.groupList) item.groupList = remove(item.groupList);
            if (item.childrenList) item.childrenList = remove(item.childrenList);
            return item;
        });
    }
    document.componentList = remove(document.componentList);
    const retained = new Set([...walkComponents(document.componentList)].map(component => component.id));
    pruneComponentOverrides(document, new Set(before.filter(id => !retained.has(id))));
}

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type LayerOrder = 'front' | 'back' | 'forward' | 'backward';
export function setComponentRects(document: ScreenDocument, rects: Readonly<Record<string, Rect>>) {
    const locations = editableGeometry(document, Object.keys(rects), undefined, ({ component }) => {
        const next = rects[component.id];
        return next.x !== component.attr.x || next.y !== component.attr.y;
    });
    for (const { component } of locations) resizeComponent(component, rects[component.id]);
}
export function moveComponents(document: ScreenDocument, ids: readonly string[], x: number, y: number, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const locations = editableSelection(document, ids, viewports);
    if (locations.some(item => item.position !== 'flow' && isAutoLayoutChild(item))) {
        throw new Error('自动布局中的位置由容器决定，请调整容器布局或图层顺序');
    }
    for (const item of locations) {
        if (item.position === 'flow') continue;
        const { component, scale, position } = item;
        component.attr.x += x / (scale.x || 1) * (position === 'fixed' && component.layoutItem?.horizontalAnchor === 'right' ? -1 : 1);
        component.attr.y += y / (scale.y || 1) * (position === 'fixed' && component.layoutItem?.verticalAnchor === 'bottom' ? -1 : 1);
    }
}
export function alignComponents(document: ScreenDocument, ids: readonly string[], alignment: Alignment, toCanvas = false, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const locations = editableGeometry(document, ids, viewports);
    const box = toCanvas ? { x: 0, y: 0, w: document.editCanvasConfig.width, h: document.editCanvasConfig.height } : selectionBounds(locations);
    if (!box) return;
    for (const { component, world, scale } of locations) {
        if (alignment === 'left') component.attr.x += (box.x - world.x) / (scale.x || 1);
        if (alignment === 'center') component.attr.x += (box.x + box.w / 2 - world.x - world.w / 2) / (scale.x || 1);
        if (alignment === 'right') component.attr.x += (box.x + box.w - world.x - world.w) / (scale.x || 1);
        if (alignment === 'top') component.attr.y += (box.y - world.y) / (scale.y || 1);
        if (alignment === 'middle') component.attr.y += (box.y + box.h / 2 - world.y - world.h / 2) / (scale.y || 1);
        if (alignment === 'bottom') component.attr.y += (box.y + box.h - world.y - world.h) / (scale.y || 1);
    }
}
export function distributeComponents(document: ScreenDocument, ids: readonly string[], axis: 'x' | 'y', viewports?: ReadonlyMap<string, ContainerViewport>) {
    const locations = editableGeometry(document, ids, viewports).sort((a, b) => a.world[axis] - b.world[axis]);
    if (locations.length < 3) return;
    const length = axis === 'x' ? 'w' : 'h';
    const first = locations[0].world, last = locations.at(-1)!.world;
    const gap = (last[axis] + last[length] - first[axis] - locations.reduce((sum, item) => sum + item.world[length], 0)) / (locations.length - 1);
    let position = first[axis];
    for (const { component, world, scale } of locations) { component.attr[axis] += (position - world[axis]) / (scale[axis] || 1); position += world[length] + gap; }
}
export function setComponentsStatus(document: ScreenDocument, ids: readonly string[], patch: DataRecord) {
    for (const item of selectionRoots(document, ids)) item.component.status = { ...record(item.component.status), ...patch };
}
export function reorderComponents(document: ScreenDocument, ids: readonly string[], order: LayerOrder) {
    const locations = editableSelection(document, ids);
    const selected = new Set(locations.map(item => item.component.id));
    const lists = new Set(locations.map(item => item.list));
    for (const list of lists) {
        if (order === 'front' || order === 'back') {
            const picked = list.filter(item => selected.has(item.id)), remaining = list.filter(item => !selected.has(item.id));
            list.splice(0, list.length, ...(order === 'front' ? [...remaining, ...picked] : [...picked, ...remaining]));
        } else if (order === 'forward') {
            for (let index = list.length - 2; index >= 0; index--) {
                if (selected.has(list[index].id) && !selected.has(list[index + 1].id)) [list[index], list[index + 1]] = [list[index + 1], list[index]];
            }
        } else {
            for (let index = 1; index < list.length; index++) {
                if (selected.has(list[index].id) && !selected.has(list[index - 1].id)) [list[index], list[index - 1]] = [list[index - 1], list[index]];
            }
        }
    }
}
export function canGroup(document: ScreenDocument, ids: readonly string[]) {
    const items = selectionRoots(document, ids);
    return items.length >= 2 && !items.some(item => isLocked(item) || isAutoLayoutChild(item)) && items.every(item => item.list === items[0].list && item.component.containerSlot === items[0].component.containerSlot);
}
export function canWrap(document: ScreenDocument, ids: readonly string[]) {
    const items = selectionRoots(document, ids);
    return items.length >= 2 && items.every(item => !isLocked(item) && item.position !== 'fixed' &&
        item.list === items[0].list && item.list !== item.parent?.groupList && item.component.containerSlot === items[0].component.containerSlot);
}
export type GroupContainer = boolean | 'flow' | 'flex';
export function groupComponents(document: ScreenDocument, ids: readonly string[], groupId: string, container: GroupContainer = false) {
    const wrap = typeof container === 'string' ? container : undefined;
    if (!(wrap ? canWrap(document, ids) : canGroup(document, ids))) throw new Error('请选择同一父级下至少两个未锁定对象');
    if (locateComponents(document).some(item => item.component.id === groupId)) throw new Error('组件 ID 已存在：' + groupId);
    const locations = selectionRoots(document, ids), list = locations[0].list;
    const components = locations.map(item => item.component);
    const x = Math.min(...components.map(item => item.attr.x)), y = Math.min(...components.map(item => item.attr.y));
    const w = Math.max(...components.map(item => item.attr.x + item.attr.w)) - x, h = Math.max(...components.map(item => item.attr.y + item.attr.h)) - y;
    const selected = new Set(components.map(item => item.id));
    const insertion = Math.max(...locations.map(item => list.indexOf(item.component)));
    const children = components.map(item => { item.attr.x -= x; item.attr.y -= y; return item; });
    const key = wrap === 'flex' ? 'FlexContainer' : container ? 'Container' : 'group';
    const group: ScreenComponent = {
        id: groupId, key, isGroup: !container, ...(container ? { isContainer: true } : {}),
        chartConfig: { key, chartKey: container ? 'V' + key : 'group', conKey: container ? 'VC' + key : 'group', title: wrap === 'flex' ? 'Flex 容器' : wrap === 'flow' ? '文档流容器' : container ? '容器' : '组合', package: 'Basics', category: container ? 'Layout' : 'group', chartFrame: container ? 'static' : 'common' },
        attr: { x, y, w, h, offsetX: 0, offsetY: 0, zIndex: 1 }, option: {},
        layer: components.every(item => item.layer === components[0].layer) ? components[0].layer : 0,
        styles: { opacity: 1, rotateZ: 0, animations: [] }, status: { lock: false, hide: false, editorHide: false },
        ...(locations[0].containerId ? { parentId: locations[0].containerId } : {}),
        ...(components[0].containerSlot !== undefined ? { containerSlot: components[0].containerSlot } : {}),
        ...(container ? { childrenList: children, containerConfig: { padding: 0, contentOffsetTop: 0, contentOffsetLeft: 0, contentOffsetRight: 0, contentOffsetBottom: 0, overflow: 'hidden', layout: 'free', background: 'transparent', border: { width: 0, color: '#ffffff', style: 'solid', radius: 0 }, flexConfig: { direction: 'row', gap: 10, justifyContent: 'flex-start', alignItems: 'flex-start' }, gridConfig: { columns: 2, rows: 2, gap: 10 } } } : { groupList: children })
    };
    if (wrap) {
        applyContainerLayout(group, wrap);
        group.containerConfig = { ...record(group.containerConfig), overflow: 'auto' };
        if (locations.some(item => item.position === 'flow')) {
            setLayoutPosition(group, 'flow');
            initializeFlowSize(group);
        }
        for (const child of children) setLayoutPosition(child, 'inherit');
    }
    if (container) for (const child of children) assignContainerParent(child, groupId);
    const next = list.filter(item => !selected.has(item.id));
    next.splice(list.slice(0, insertion + 1).filter(item => !selected.has(item.id)).length, 0, group);
    list.splice(0, list.length, ...next);
    return [groupId];
}
function assignContainerParent(component: ScreenComponent, parentId?: string) {
    if (parentId) component.parentId = parentId; else delete component.parentId;
    if (component.groupList) component.groupList.forEach(child => assignContainerParent(child, parentId));
}

export interface LayoutPlacement {
    parentId: string | null;
    position: 'flow' | 'absolute';
    anchorId?: string;
    side?: 'before' | 'after';
    rects?: Readonly<Record<string, Rect>>;
}

export function placeLayoutItems(document: ScreenDocument, ids: readonly string[], placement: LayoutPlacement) {
    const selected = editableSelection(document, ids), all = locateComponents(document);
    if (!selected.length) return;
    const parent = all.find(item => item.component.id === placement.parentId);
    if (placement.parentId && (!parent?.component.childrenList || isLocked(parent))) throw new Error('目标不是可编辑容器');
    if (parent && selected.some(({ component }) => parent.component === component || parent.ancestors.includes(component))) {
        throw new Error('不能将对象移入自身或后代');
    }
    const list = parent?.component.childrenList || document.componentList;
    const anchor = placement.anchorId ? list.find(child => child.id === placement.anchorId) : undefined;
    if (placement.anchorId && !anchor) throw new Error('插入位置已变化');
    if (anchor && selected.some(item => item.component === anchor)) return;
    if (anchor && isLocked(all.find(item => item.component === anchor)!)) throw new Error('目标图层不可编辑');

    const layout = childLayout(document.editCanvasConfig, parent?.component);
    const keepOrder = placement.position === 'absolute' && !anchor && selected.every(item => item.list === list);
    const picked = new Set(selected.map(item => item.component));
    if (placement.position === 'flow' && selected.every(item => item.list === list && item.position === 'flow' && (!anchor || item.component.containerSlot === anchor.containerSlot))) {
        const flow = list.filter(item => effectivePosition(item, layout) === 'flow');
        const remaining = flow.filter(item => !picked.has(item));
        const index = anchor ? remaining.indexOf(anchor) + (placement.side === 'after' ? 1 : 0) : remaining.length;
        remaining.splice(index, 0, ...selected.map(item => item.component));
        if (flow.every((item, index) => item === remaining[index])) return;
    }
    if (!keepOrder) for (const item of selected) item.list.splice(item.list.indexOf(item.component), 1);
    const index = anchor ? list.indexOf(anchor) + (placement.side === 'after' ? 1 : 0) : list.length;
    for (const { component } of selected) {
        const rect = placement.rects?.[component.id];
        if (placement.position === 'absolute' && rect) resizeComponent(component, rect);
        if (effectivePosition(component, layout) !== placement.position) {
            const followsParent = placement.position === 'flow' ? layout === 'flow' || layout === 'flex' : layout === 'free';
            setLayoutPosition(component, followsParent ? 'inherit' : placement.position);
        }
        assignContainerParent(component, placement.parentId ?? undefined);
        if (anchor) {
            if (anchor.containerSlot === undefined) delete component.containerSlot;
            else component.containerSlot = anchor.containerSlot;
        } else assignContainerSlot(parent?.component, component);
    }
    if (!keepOrder) list.splice(index, 0, ...selected.map(item => item.component));
}
export function ungroupComponents(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>) {
    const locations = editableSelection(document, ids, viewports), nextSelection: string[] = [];
    if (locations.some(item => item.component.sharedComponent)) throw new Error('公共组件引用不能解组，请编辑其内部对象');
    const before = locateComponents(document, viewports);
    for (const { component, list, containerId } of locations) {
        if (!component.groupList && !component.childrenList) continue;
        const children = [...component.groupList || [], ...component.childrenList || []];
        const location = before.find(item => item.component.id === component.id)!;
        const parentX = location.world.x - location.local.x, parentY = location.world.y - location.local.y;
        for (const child of children) {
            const childRect = before.find(item => item.component.id === child.id)!.world;
            resizeComponent(child, { x: (childRect.x - parentX) / (location.scale.x || 1), y: (childRect.y - parentY) / (location.scale.y || 1), w: childRect.w / (location.scale.x || 1), h: childRect.h / (location.scale.y || 1) });
            assignContainerParent(child, containerId);
            if (component.containerSlot !== undefined) child.containerSlot = component.containerSlot; else delete child.containerSlot;
            nextSelection.push(child.id);
        }
        list.splice(list.indexOf(component), 1, ...children);
    }
    return nextSelection;
}
export function reparentComponents(document: ScreenDocument, ids: readonly string[], targetId: string | null, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const locations = editableSelection(document, ids, viewports);
    const originalTarget = targetId ? locateComponents(document, viewports).find(item => item.component.id === targetId) : undefined;
    if (targetId && (!originalTarget?.component.childrenList || isLocked(originalTarget))) throw new Error('目标不是可编辑容器');
    if (originalTarget && locations.some(item => item.component.id === targetId || originalTarget.ancestors.includes(item.component))) throw new Error('不能将对象移入自身或后代');
    const layout = childLayout(document.editCanvasConfig, originalTarget?.component);
    if (layout === 'flow' || layout === 'flex') return placeLayoutItems(document, ids, { parentId: targetId, position: 'flow' });
    for (const item of locations) item.list.splice(item.list.indexOf(item.component), 1);
    // 移除自动布局子项会使目标容器重排，必须使用重排后的坐标换算。
    const target = targetId ? locateComponents(document, viewports).find(item => item.component.id === targetId)! : undefined;
    const list = target?.component.childrenList || document.componentList;
    const inset = target ? containerChildInsets(target.component) : { left: 0, top: 0 }, viewport = targetId ? viewports?.get(targetId) : undefined;
    for (const item of locations) {
        resizeComponent(item.component, { x: item.world.x - (target?.world.x || 0) - inset.left + (viewport?.scrollLeft || 0), y: item.world.y - (target?.world.y || 0) - inset.top + (viewport?.scrollTop || 0), w: item.world.w, h: item.world.h });
        if (item.position === 'flow' && effectivePosition(item.component, layout) === 'flow') setLayoutPosition(item.component, 'inherit');
        assignContainerParent(item.component, targetId || undefined); assignContainerSlot(target?.component, item.component);
        list.push(item.component);
    }
}
export function placeComponents(document: ScreenDocument, ids: readonly string[], targetId: string, position: 'before' | 'after', viewports?: ReadonlyMap<string, ContainerViewport>) {
    const selected = editableSelection(document, ids, viewports), originalTarget = locateComponents(document, viewports).find(item => item.component.id === targetId);
    if (!originalTarget || isLocked(originalTarget)) throw new Error('目标图层不可编辑');
    if (selected.some(item => item.component.id === targetId || originalTarget.ancestors.includes(item.component))) throw new Error('不能将对象移入自身或后代');
    if (originalTarget.position === 'flow' && originalTarget.list !== originalTarget.parent?.groupList) {
        return placeLayoutItems(document, ids, { parentId: originalTarget.parent?.id ?? null, position: 'flow', anchorId: targetId, side: position });
    }
    if (selected.some(item => item.runtimeBounds) && selected.every(item => item.list === originalTarget.list)) {
        for (const item of selected) item.list.splice(item.list.indexOf(item.component), 1);
        originalTarget.list.splice(originalTarget.list.indexOf(originalTarget.component) + (position === 'after' ? 1 : 0), 0, ...selected.map(item => item.component));
        return;
    }
    for (const item of selected) item.list.splice(item.list.indexOf(item.component), 1);
    const target = locateComponents(document, viewports).find(item => item.component.id === targetId)!;
    const x = target.world.x - target.local.x, y = target.world.y - target.local.y;
    for (const item of selected) {
        resizeComponent(item.component, { x: (item.world.x - x) / (target.scale.x || 1), y: (item.world.y - y) / (target.scale.y || 1), w: item.world.w / (target.scale.x || 1), h: item.world.h / (target.scale.y || 1) });
        if (item.position === 'flow' && target.position === 'absolute' && target.layout !== 'legacy-flex' && target.layout !== 'grid') setLayoutPosition(item.component, 'absolute');
        assignContainerParent(item.component, target.containerId);
        if (target.component.containerSlot !== undefined) item.component.containerSlot = target.component.containerSlot; else delete item.component.containerSlot;
    }
    const index = target.list.indexOf(target.component) + (position === 'after' ? 1 : 0);
    target.list.splice(index, 0, ...selected.map(item => item.component));
}
