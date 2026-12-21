import type { DataRecord, ScreenComponent, ScreenDocument } from './types.js';
import { childLayout, effectivePosition, type ChildLayout, type EffectivePosition } from './layout.js';

export interface Rect { x: number; y: number; w: number; h: number }
export interface ContainerViewport { w: number; h: number; scrollLeft: number; scrollTop: number; hiddenFromLayout?: readonly string[]; layoutOnly?: boolean }
export interface ComponentLocation {
    component: ScreenComponent;
    list: ScreenComponent[];
    parent?: ScreenComponent;
    ancestors: readonly ScreenComponent[];
    containerId?: string;
    local: Rect;
    world: Rect;
    scale: { x: number; y: number };
    layout?: ChildLayout;
    position?: EffectivePosition;
    runtimeBounds?: boolean;
}
export const record = (value: unknown): DataRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
const numeric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;
export function containerInsets(component: ScreenComponent) {
    const config = record(component.containerConfig);
    const padding = numeric(config.padding);
    return { left: padding + numeric(config.contentOffsetLeft), top: padding + numeric(config.contentOffsetTop),
        right: padding + numeric(config.contentOffsetRight), bottom: padding + numeric(config.contentOffsetBottom) };
}
export function containerBorderWidth(component: ScreenComponent) {
    const border = record(record(component.containerConfig).border);
    return ['none', 'hidden'].includes(String(border.style)) ? 0 : Math.max(0, numeric(border.width));
}
export function containerOverflow(value: unknown) {
    return value === 'visible' || value === 'auto' || value === 'scroll' ? value : 'hidden';
}
export function containerChildInsets(component: ScreenComponent) {
    const key = component.key || component.chartConfig?.key, config = record(component.containerConfig);
    const insets = containerInsets(component);
    if (config.layoutEngine === 'css' && (config.layout === 'flow' || config.layout === 'flex')) {
        const border = containerBorderWidth(component);
        return { left: insets.left + border, top: insets.top + border, right: insets.right + border, bottom: insets.bottom + border };
    }
    if (['FlexContainer', 'GridContainer'].includes(String(key)) && config.layout !== 'flex' && config.layout !== 'grid') return { left: 0, top: 0, right: 0, bottom: 0 };
    if (key === 'Container') {
        const border = containerBorderWidth(component), padding = numeric(config.padding);
        if (config.layout === 'grid' || config.layout === 'flex') return { left: border + padding + insets.left, top: border + padding + numeric(config.contentOffsetTop) + insets.top, right: 0, bottom: 0 };
        return { left: border + padding, top: border + padding + numeric(config.contentOffsetTop), right: border + padding, bottom: border + padding };
    }
    if (!['ScreenPanelBase', 'ScreenContentCard', 'ScreenSectionCard'].includes(String(key))) return insets;
    // 旧卡片的自由布局子节点相对卡片本身定位；内边距只参与自动布局。
    const automatic = config.layout === 'flex' || config.layout === 'grid';
    const base = automatic ? insets : { left: 0, top: 0, right: 0, bottom: 0 };
    const border = key === 'ScreenSectionCard' || ['none', 'hidden'].includes(String(component.option.bodyBorderStyle))
        ? 0 : Math.max(0, numeric(component.option.bodyBorderWidth));
    return { left: base.left + border, top: base.top + border, right: base.right - border, bottom: base.bottom - border };
}
export function containerResponsiveInsets(component: ScreenComponent) {
    const key = component.key || component.chartConfig?.key;
    return ['Container', 'FlexContainer', 'GridContainer', 'ScreenPanelBase', 'ScreenContentCard', 'ScreenSectionCard'].includes(String(key))
        ? { left: 0, top: 0, right: 0, bottom: 0 } : containerChildInsets(component);
}
export function isAutoLayoutChild(location: ComponentLocation) {
    if (location.layout) return location.position === 'flow' || location.position !== 'fixed' && (location.layout === 'legacy-flex' || location.layout === 'grid');
    return Boolean(location.parent?.childrenList?.includes(location.component) && ['flex', 'grid'].includes(String(record(location.parent.containerConfig).layout)));
}
export function containerTabs(component: ScreenComponent) {
    return (Array.isArray(component.option.tabs) ? component.option.tabs : []).map(record) as (DataRecord & { key: string; label: string })[];
}
export function activeContainerTab(component: ScreenComponent) {
    const tabs = containerTabs(component);
    return tabs.some(tab => tab.key === component.option.activeTab) ? String(component.option.activeTab) : tabs[0]?.key || '';
}
export function containerChildren(component: ScreenComponent, active = activeContainerTab(component)) {
    const children = component.childrenList || [];
    if ((component.key || component.chartConfig?.key) !== 'TabsContainer') return children;
    const tabs = containerTabs(component), known = new Set(tabs.map(tab => tab.key));
    return children.filter(child => (known.has(String(child.containerSlot || '')) ? child.containerSlot : tabs[0]?.key) === active);
}
export function isInActiveContainerTab(location: ComponentLocation) {
    const path = [...location.ancestors, location.component];
    return location.ancestors.every((parent, index) => !parent.childrenList?.includes(path[index + 1]) || containerChildren(parent).includes(path[index + 1]));
}
export function assignContainerSlot(parent: ScreenComponent | undefined, child: ScreenComponent) {
    if ((parent?.key || parent?.chartConfig?.key) === 'TabsContainer') child.containerSlot = activeContainerTab(parent!);
    else delete child.containerSlot;
}
function fractionalTracks(available: number, minimums: number[]) {
    const sizes = minimums.map(() => 0);
    let pending = minimums.map((_, index) => index), remaining = available;
    while (pending.length) {
        const share = Math.max(0, remaining / pending.length), fixed = pending.filter(index => minimums[index] > share);
        if (!fixed.length) { pending.forEach(index => { sizes[index] = share; }); break; }
        fixed.forEach(index => { sizes[index] = minimums[index]; remaining -= sizes[index]; });
        pending = pending.filter(index => !fixed.includes(index));
    }
    return sizes;
}
function gridMinimums(items: ScreenComponent[], columns: number, rows: number) {
    const rowCount = Math.max(rows, Math.ceil(items.length / columns)), columnMinimums = Array<number>(columns).fill(0), rowMinimums = Array<number>(rowCount).fill(0);
    items.forEach((child, index) => {
        const column = index % columns, row = Math.floor(index / columns);
        columnMinimums[column] = Math.max(columnMinimums[column], numeric(child.attr.w));
        rowMinimums[row] = Math.max(rowMinimums[row], numeric(child.attr.h));
    });
    return { rowCount, columnMinimums, rowMinimums, implicit: rowMinimums.slice(rows) };
}
function legacyGridTracks(items: ScreenComponent[], columns: number, rows: number, width: number, height: number, gap: number) {
    const { rowCount, columnMinimums, rowMinimums, implicit } = gridMinimums(items, columns, rows);
    const tracksX = fractionalTracks(width - gap * (columns - 1), columnMinimums);
    const tracksY = [...fractionalTracks(height - gap * (rowCount - 1) - implicit.reduce((sum, value) => sum + value, 0), rowMinimums.slice(0, rows)), ...implicit];
    return { tracksX, tracksY };
}
function placeLegacyGrid(rects: Map<string, Rect>, items: ScreenComponent[], columns: number, rows: number, width: number, height: number, gap: number) {
    const { tracksX, tracksY } = legacyGridTracks(items, columns, rows, width, height, gap);
    const offsets = (tracks: number[]) => { let position = 0; return tracks.map(track => { const offset = position; position += track + gap; return offset; }); };
    const x = offsets(tracksX), y = offsets(tracksY);
    items.forEach((child, index) => rects.set(child.id, { x: x[index % columns], y: y[Math.floor(index / columns)], w: child.attr.w, h: child.attr.h }));
}
export function containerGridExtent(component: ScreenComponent, size: Pick<Rect, 'w' | 'h'> = component.attr, children = containerChildren(component)) {
    const config = record(component.containerConfig), grid = record(config.gridConfig), insets = containerInsets(component);
    const columns = Math.max(1, Math.floor(numeric(grid.columns) || 2)), rows = Math.max(1, Math.floor(numeric(grid.rows) || 2)), gap = numeric(grid.gap);
    const items = children.filter(child => !record(child.status).hide), { rowCount, columnMinimums, rowMinimums, implicit } = gridMinimums(items, columns, rows);
    const innerWidth = insets.left + insets.right + gap * (columns - 1) + columnMinimums.reduce((sum, value) => sum + value, 0);
    const innerHeight = insets.top + insets.bottom + gap * (rowCount - 1) + Math.max(0, ...rowMinimums.slice(0, rows)) * rows + implicit.reduce((sum, value) => sum + value, 0);
    const border = containerBorderWidth(component), padding = numeric(config.padding);
    const outerWidth = Math.max(0, size.w - 2 * (border + padding)), outerHeight = Math.max(0, size.h - 2 * (border + padding) - numeric(config.contentOffsetTop));
    return { w: fractionalTracks(outerWidth - gap * (columns - 1), [innerWidth, ...Array<number>(columns - 1).fill(0)])[0],
        h: fractionalTracks(outerHeight - gap * (rows - 1), [innerHeight, ...Array<number>(rows - 1).fill(0)])[0] };
}
export function containerChildRects(component: ScreenComponent, size: Pick<Rect, 'w' | 'h'> = component.attr, children = containerChildren(component)): Map<string, Rect> {
    const config = record(component.containerConfig);
    const rects = new Map(children.map(child => [child.id, { x: child.attr.x, y: child.attr.y, w: child.attr.w, h: child.attr.h }]));
    if (config.layout === 'flex' && config.layoutEngine === 'css' || config.layout !== 'flex' && config.layout !== 'grid') return rects;
    const insets = containerInsets(component), key = component.key || component.chartConfig?.key;
    let width = Math.max(0, size.w - insets.left - insets.right), height = Math.max(0, size.h - insets.top - insets.bottom);
    if (key === 'Container' && config.layout === 'flex') {
        const border = containerBorderWidth(component), padding = numeric(config.padding);
        width = Math.max(0, size.w - 2 * (border + padding) - insets.left - insets.right);
        height = Math.max(0, size.h - 2 * (border + padding) - numeric(config.contentOffsetTop) - insets.top - insets.bottom);
    }
    const items = children.filter(child => !record(child.status).hide && child.layoutItem?.position !== 'fixed');
    if (config.layout === 'grid') {
        const grid = record(config.gridConfig), columns = Math.max(1, Math.floor(numeric(grid.columns) || 2)), rows = Math.max(1, Math.floor(numeric(grid.rows) || 2));
        const gap = numeric(grid.gap);
        if (key === 'Container') {
            // 旧容器的内容层与子项层各自使用一次网格，外层第一格由内层最小内容撑开。
            const extent = containerGridExtent(component, size, items);
            placeLegacyGrid(rects, items, columns, rows, Math.max(0, extent.w - insets.left - insets.right), Math.max(0, extent.h - insets.top - insets.bottom), gap);
            return rects;
        }
        if (['FlexContainer', 'GridContainer', 'ScreenPanelBase', 'ScreenContentCard', 'ScreenSectionCard'].includes(String(key))) {
            placeLegacyGrid(rects, items, columns, rows, width, height, gap);
            return rects;
        }
        const w = Math.max(0, (width - gap * (columns - 1)) / columns), h = Math.max(0, (height - gap * (rows - 1)) / rows);
        items.forEach((child, index) => rects.set(child.id, { x: (index % columns) * (w + gap), y: Math.floor(index / columns) * (h + gap), w, h }));
        return rects;
    }
    const flex = record(config.flexConfig), vertical = String(flex.direction).startsWith('column'), reverse = String(flex.direction).endsWith('reverse');
    const gap = numeric(flex.gap), main = vertical ? height : width, cross = vertical ? width : height;
    const sizes = items.map(child => ({ w: config.flexItemAutoWidth ? vertical ? width : Math.max(0, (width - gap * (items.length - 1)) / Math.max(1, items.length)) : child.attr.w, h: child.attr.h }));
    const occupied = sizes.reduce((sum, size) => sum + (vertical ? size.h : size.w), 0) + gap * Math.max(0, items.length - 1);
    const remaining = main - occupied;
    let cursor = flex.justifyContent === 'center' ? remaining / 2 : flex.justifyContent === 'flex-end' ? remaining : 0;
    let spacing = gap;
    if (remaining > 0 && flex.justifyContent === 'space-between' && items.length > 1) spacing += remaining / (items.length - 1);
    if (remaining > 0 && flex.justifyContent === 'space-around') { spacing += remaining / Math.max(1, items.length); cursor = remaining / Math.max(1, items.length) / 2; }
    if (remaining > 0 && flex.justifyContent === 'space-evenly') { spacing += remaining / (items.length + 1); cursor = remaining / (items.length + 1); }
    items.forEach((child, index) => {
        const size = sizes[index], length = vertical ? size.h : size.w, crossSize = vertical ? size.w : size.h;
        const offset = flex.alignItems === 'center' ? (cross - crossSize) / 2 : flex.alignItems === 'flex-end' ? cross - crossSize : 0;
        const position = reverse ? main - cursor - length : cursor;
        rects.set(child.id, { x: vertical ? offset : position, y: vertical ? position : offset, ...size }); cursor += length + spacing;
    });
    return rects;
}
export function containerSingleLayerExtent(component: ScreenComponent, size: Pick<Rect, 'w' | 'h'> = component.attr, children = containerChildren(component)) {
    const config = record(component.containerConfig), insets = containerInsets(component), items = children.filter(child => !record(child.status).hide);
    const width = Math.max(0, size.w - insets.left - insets.right), height = Math.max(0, size.h - insets.top - insets.bottom);
    let right = width, bottom = height;
    for (const rect of containerChildRects(component, size, items).values()) {
        right = Math.max(right, rect.x + rect.w); bottom = Math.max(bottom, rect.y + rect.h);
    }
    if (config.layout === 'grid') {
        const grid = record(config.gridConfig), columns = Math.max(1, Math.floor(numeric(grid.columns) || 2)), rows = Math.max(1, Math.floor(numeric(grid.rows) || 2)), gap = numeric(grid.gap);
        const { tracksX, tracksY } = legacyGridTracks(items, columns, rows, width, height, gap);
        right = Math.max(right, tracksX.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, tracksX.length - 1));
        bottom = Math.max(bottom, tracksY.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, tracksY.length - 1));
    }
    return { w: right + insets.right, h: bottom + insets.bottom };
}
export function locateComponents(document: ScreenDocument, viewports?: ReadonlyMap<string, ContainerViewport>): ComponentLocation[] {
    const locations: ComponentLocation[] = [];
    function visit(list: ScreenComponent[], x: number, y: number, ancestors: ScreenComponent[], layout: ChildLayout,
        containerId?: string, rects?: Map<string, Rect>, grouped = false, parentRuntime = false) {
        for (const component of list) {
            const local = rects?.get(component.id) || component.attr;
            const world = { x: x + local.x, y: y + local.y, w: local.w, h: local.h };
            const scale = { x: component.attr.w ? local.w / component.attr.w : 1, y: component.attr.h ? local.h / component.attr.h : 1 };
            const position = effectivePosition(component, layout, grouped), runtimeBounds = parentRuntime || position !== 'absolute';
            locations.push({ component, list, parent: ancestors.at(-1), ancestors, world, local, scale, containerId, layout, position, runtimeBounds });
            if (component.groupList) {
                const sx = component.attr.w ? world.w / component.attr.w : 1, sy = component.attr.h ? world.h / component.attr.h : 1;
                const children = new Map(component.groupList.map(child => [child.id, { x: child.attr.x * sx, y: child.attr.y * sy, w: child.attr.w * sx, h: child.attr.h * sy }]));
                visit(component.groupList, world.x, world.y, [...ancestors, component], 'free', containerId, children, true, runtimeBounds);
            }
            if (component.childrenList) {
                const inset = containerChildInsets(component), viewport = viewports?.get(component.id);
                const hidden = new Set(viewport?.hiddenFromLayout || []), children = containerChildren(component).filter(child => !hidden.has(child.id));
                const mode = childLayout(document.editCanvasConfig, component);
                const native = mode === 'flow' || mode === 'flex' || mode === 'free' && record(component.containerConfig).layoutEngine === 'css';
                const projected = mode === 'legacy-flex' || mode === 'grid' ? containerChildRects(component, viewport && !viewport.layoutOnly ? viewport : world, children) : undefined;
                visit(component.childrenList, world.x + inset.left - (viewport?.scrollLeft || 0), world.y + inset.top - (viewport?.scrollTop || 0),
                    [...ancestors, component], mode, component.id, projected, false, runtimeBounds || native);
            }
        }
    }
    visit(document.componentList, 0, 0, [], childLayout(document.editCanvasConfig));
    return locations;
}
export function selectionRoots(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>): ComponentLocation[] {
    const selected = new Set(ids);
    return locateComponents(document, viewports).filter(item => selected.has(item.component.id) && !item.ancestors.some(parent => selected.has(parent.id)));
}
export function isLocked(location: ComponentLocation) {
    return [location.component, ...location.ancestors].some(component => record(component.status).lock === true);
}
export function selectionBounds(locations: readonly ComponentLocation[]): Rect | null {
    if (!locations.length) return null;
    const x = Math.min(...locations.map(item => item.world.x)), y = Math.min(...locations.map(item => item.world.y));
    return { x, y, w: Math.max(...locations.map(item => item.world.x + item.world.w)) - x,
        h: Math.max(...locations.map(item => item.world.y + item.world.h)) - y };
}
export function editableSelection(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>,
    requiresUnlocked: (location: ComponentLocation) => boolean = () => true) {
    const locations = selectionRoots(document, ids, viewports);
    if (locations.some(location => requiresUnlocked(location) && isLocked(location))) throw new Error('选中对象已锁定，请先解锁');
    return locations;
}
export function editableGeometry(document: ScreenDocument, ids: readonly string[], viewports?: ReadonlyMap<string, ContainerViewport>,
    changesPosition?: (location: ComponentLocation) => boolean) {
    const locations = editableSelection(document, ids, viewports, changesPosition);
    if (locations.some(isAutoLayoutChild)) throw new Error('自动布局中的位置由容器决定，请调整容器布局或图层顺序');
    return locations;
}
export function resizeComponent(component: ScreenComponent, next: Rect) {
    const scaleX = component.attr.w ? next.w / component.attr.w : 1, scaleY = component.attr.h ? next.h / component.attr.h : 1;
    if (component.groupList) {
        for (const child of component.groupList) resizeComponent(child, { x: child.attr.x * scaleX, y: child.attr.y * scaleY, w: child.attr.w * scaleX, h: child.attr.h * scaleY });
    }
    Object.assign(component.attr, next);
}
