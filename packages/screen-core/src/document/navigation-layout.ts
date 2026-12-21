import { containerChildRects, containerChildren, record, type ContainerViewport } from './tree.js';
import type { DataRecord, ScreenComponent, ScreenDocument } from './types.js';

const toNumber = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function projectContainerConfig(kind: string, attr: Pick<ScreenComponent['attr'], 'w' | 'h'>, option: DataRecord, base: DataRecord): DataRecord {
    if (kind === 'SearchCard') {
        const reserved = option.showSearchButton || option.showResetButton ? toNumber(option.actionsWidth, 0) + toNumber(option.contentGap, 0) : 0, left = option.actionsPosition === 'left';
        return { ...base, padding: toNumber(option.cardPadding, 0), contentOffsetLeft: left ? reserved : 0, contentOffsetRight: left ? 0 : reserved, overflow: 'hidden', flexItemAutoWidth: option.childrenAutoWidth !== false };
    }
    if (kind !== 'SideRoute') return base;
    const width = toNumber(attr.w, toNumber(option.expandedWidth, 318)), height = toNumber(attr.h, 840), slotHeight = Math.max(0, toNumber(option.footerSlotHeight, 44)), bottom = Math.max(0, toNumber(option.footerSlotBottom, 24)), padding = Math.max(0, toNumber(option.footerSlotPaddingX, 22)), top = Math.max(0, height - slotHeight - bottom);
    return { ...base, padding: 0, contentOffsetTop: top, contentOffsetLeft: padding, contentOffsetRight: padding, contentOffsetBottom: bottom, overflow: 'hidden', layout: option.footerSlotLayout === 'free' ? 'free' : 'flex', flexItemAutoWidth: false, background: 'transparent', border: { ...record(base.border), width: 0, color: 'transparent' }, dropRegion: { x: padding, y: top, w: Math.max(0, width - padding * 2), h: slotHeight }, flexConfig: { direction: 'row', justifyContent: option.footerSlotJustify || 'center', alignItems: option.footerSlotAlign || 'center', gap: Math.max(0, toNumber(option.footerSlotGap, 8)) } };
}

export function projectNavigationContainer(component: ScreenComponent, size: Pick<ScreenComponent['attr'], 'w' | 'h'> = component.attr): ScreenComponent {
    const kind = component.key || component.chartConfig?.key;
    if (!component.childrenList || !['SearchCard', 'SideRoute'].includes(String(kind))) return component;
    const base = record(component.containerConfig), config = projectContainerConfig(String(kind), size, component.option, base);
    return JSON.stringify(base) === JSON.stringify(config) ? component : { ...component, containerConfig: config };
}

export function projectNavigationDocument(document: ScreenDocument, viewports?: ReadonlyMap<string, ContainerViewport>): ScreenDocument {
    const project = (component: ScreenComponent, size = component.attr): ScreenComponent => {
        let result = projectNavigationContainer(component, size);
        const viewport = viewports?.get(component.id), hidden = new Set(viewport?.hiddenFromLayout || []);
        const childRects = result.childrenList ? containerChildRects(result, viewport && !viewport.layoutOnly ? viewport : size, containerChildren(result).filter(child => !hidden.has(child.id))) : null;
        for (const key of ['childrenList', 'groupList'] as const) if (result[key]) {
            const children = result[key].map(child => project(child, key === 'childrenList' ? { ...child.attr, ...childRects?.get(child.id) } : { ...child.attr, w: child.attr.w * (component.attr.w ? size.w / component.attr.w : 1), h: child.attr.h * (component.attr.h ? size.h / component.attr.h : 1) }));
            if (children.some((child, index) => child !== result[key]![index])) result = { ...result, [key]: children };
        }
        return result;
    };
    const components = document.componentList.map(component => project(component));
    return components.some((component, index) => component !== document.componentList[index]) ? { ...document, componentList: components } : document;
}
