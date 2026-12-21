import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { containerChildInsets, containerOverflow, hasIntrinsicHeight, itemSize, record, type ChildLayout, type LayoutSize, type Rect, type ScreenComponent } from '@w3d/screen-core';

function cssSize(size: LayoutSize) {
    if (size.mode === 'px') return size.value;
    if (size.mode === 'percent') return size.value + '%';
    return 'auto';
}

export function flowItemStyle(component: ScreenComponent, layout: ChildLayout, vertical: boolean): CSSProperties {
    const width = itemSize(component, 'width'), height = itemSize(component, 'height');
    const main = vertical ? height : width;
    const fills = layout === 'flex' && main.mode === 'fill';
    return {
        position: 'relative',
        width: width.mode === 'fill' && !(fills && !vertical) ? component.attr.w : cssSize(width),
        height: height.mode === 'fill' && !(fills && vertical) || height.mode === 'auto' && !hasIntrinsicHeight(component) && !component.layoutItem?.aspectRatio ?
            component.attr.h : cssSize(height),
        aspectRatio: height.mode === 'auto' ? component.layoutItem?.aspectRatio : undefined,
        flex: fills ? main.value + ' 1 0px' : undefined
    };
}

export function nativeChildStyle(component: ScreenComponent, layout: ChildLayout, natural: boolean, owned = false): CSSProperties {
    const config = record(component.containerConfig), flex = record(config.flexConfig);
    const inset = owned ? { left: 0, right: 0, top: 0, bottom: 0 } : containerChildInsets(component);
    const overflow = containerOverflow(config.overflow);
    const radius = Number(record(config.border).radius) || 0;
    return {
        position: natural ? 'relative' : 'absolute',
        ...(natural ? { margin: [inset.top, inset.right, inset.bottom, inset.left].map(value => value + 'px').join(' ') } : inset),
        overflow,
        borderRadius: overflow !== 'visible' && radius ? Math.max(0, radius - Math.min(inset.top, inset.right, inset.bottom, inset.left)) : undefined,
        display: layout === 'flex' ? 'flex' : 'flow-root',
        ...(layout === 'flex' ? {
            flexDirection: flex.direction as CSSProperties['flexDirection'],
            flexWrap: flex.wrap === true ? 'wrap' : 'nowrap',
            justifyContent: flex.justifyContent as CSSProperties['justifyContent'],
            alignItems: flex.alignItems as CSSProperties['alignItems'],
            gap: Number(flex.gap) || 0
        } : {})
    };
}

export function MeasuredItem({ size, children }: { size: Rect; children: (value: Rect) => ReactNode }) {
    const marker = useRef<HTMLSpanElement>(null);
    const [measured, setMeasured] = useState<{ w: number; h: number }>();
    useLayoutEffect(() => {
        const element = marker.current?.parentElement;
        if (!element) return;
        let frame = 0;
        const observer = new ResizeObserver(([entry]) => {
            const box = entry.borderBoxSize?.[0];
            const w = box?.inlineSize ?? entry.contentRect.width, h = box?.blockSize ?? entry.contentRect.height;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => setMeasured(previous => previous?.w === w && previous.h === h ? previous : { w, h }));
        });
        observer.observe(element);
        return () => { observer.disconnect(); cancelAnimationFrame(frame); };
    }, []);
    return <><span ref={marker} hidden />{children(measured ? { ...size, ...measured } : size)}</>;
}

export function elementRect(element: Element, origin: Pick<DOMRect, 'left' | 'top'>, scale: number, scaleY = scale): Rect {
    const rect = element.getBoundingClientRect();
    return { x: (rect.left - origin.left) / scale, y: (rect.top - origin.top) / scaleY, w: rect.width / scale, h: rect.height / scaleY };
}

export function canvasComponent(host: HTMLElement, id: string) {
    return Array.from(host.querySelectorAll<HTMLElement>('.screen-component[data-id="' + CSS.escape(id) + '"]'))
        .find(element => element.closest('.screen-canvas-host') === host && element.getClientRects().length);
}

export function parentLayoutBox(element: HTMLElement) {
    return element.parentElement?.closest<HTMLElement>('[data-layout-owner]');
}

export function localDropRect(surface: HTMLElement, rect: Rect, origin: DOMRect, scale: number, scaleY: number): Rect {
    const box = elementRect(surface, origin, scale, scaleY);
    return {
        ...rect,
        x: rect.x - box.x + surface.scrollLeft - surface.clientLeft,
        y: rect.y - box.y + surface.scrollTop - surface.clientTop
    };
}

export interface FlowInsertion {
    anchorId?: string;
    side?: 'before' | 'after';
    guide: Rect;
}

function flowBoxes(surface: HTMLElement, scale: number, scaleY: number) {
    const style = getComputedStyle(surface), vertical = style.display !== 'flex' || style.flexDirection.startsWith('column');
    const bounds = surface.getBoundingClientRect(), x = surface.scrollLeft - surface.clientLeft, y = surface.scrollTop - surface.clientTop;
    const items = [...surface.children].flatMap(element => {
        if (element.getAttribute('data-layout-position') !== 'flow') return [];
        const rect = elementRect(element, bounds, scale, scaleY);
        return [{ element, id: element.getAttribute('data-id') || '', rect: { ...rect, x: rect.x + x, y: rect.y + y } }];
    });
    return { items, vertical, reverse: style.flexDirection.endsWith('reverse') };
}

export function createFlowInsertionProbe() {
    let observed: HTMLElement | undefined, observer: ResizeObserver | undefined, boxes: ReturnType<typeof flowBoxes> | undefined;
    let width = 0, height = 0, childCount = 0, zoom = 1, zoomY = 1;
    const reset = () => { observer?.disconnect(); observed = undefined; boxes = undefined; };
    return {
        reset,
        read(surface: HTMLElement, scale: number, scaleY: number) {
            const changed = observed !== surface || childCount !== surface.childElementCount;
            if (changed || !boxes || width !== surface.clientWidth || height !== surface.clientHeight || zoom !== scale || zoomY !== scaleY) {
                observed = surface;
                ({ clientWidth: width, clientHeight: height, childElementCount: childCount } = surface);
                zoom = scale; zoomY = scaleY;
                boxes = flowBoxes(surface, scale, scaleY);
            }
            if (changed) {
                observer ||= new ResizeObserver(() => { boxes = undefined; });
                observer.disconnect();
                observer.observe(surface);
                for (const item of boxes.items) observer.observe(item.element);
            }
            return boxes;
        }
    };
}

export function flowInsertion(surface: HTMLElement, id: string, x: number, y: number, origin: DOMRect, scale: number, scaleY: number,
    probe?: ReturnType<typeof createFlowInsertionProbe>): FlowInsertion {
    const { items, vertical, reverse } = probe?.read(surface, scale, scaleY) || flowBoxes(surface, scale, scaleY);
    const bounds = elementRect(surface, origin, scale, scaleY);
    const left = bounds.x + surface.clientLeft - surface.scrollLeft, top = bounds.y + surface.clientTop - surface.scrollTop;
    const localX = (x - origin.left) / scale - left, localY = (y - origin.top) / scaleY - top;
    const main = vertical ? localY : localX, cross = vertical ? localX : localY;
    let nearest: typeof items[number] | undefined, distance = Infinity, offset = Infinity;
    for (const item of items) {
        if (item.id === id) continue;
        const { rect } = item, start = vertical ? rect.x : rect.y, end = start + (vertical ? rect.w : rect.h);
        const nextDistance = Math.max(start - cross, cross - end, 0);
        const nextOffset = Math.abs(main - (vertical ? rect.y + rect.h / 2 : rect.x + rect.w / 2));
        if (nextDistance < distance || nextDistance === distance && nextOffset < offset) {
            nearest = item; distance = nextDistance; offset = nextOffset;
        }
    }
    const box = nearest?.rect || { x: 0, y: 0, w: surface.clientWidth, h: surface.clientHeight };
    const start = vertical ? box.y : box.x, length = vertical ? box.h : box.w;
    const beforeEdge = main < start + length / 2;
    return {
        anchorId: nearest?.id,
        side: nearest ? beforeEdge !== reverse ? 'before' : 'after' : undefined,
        guide: {
            x: left + box.x + (!vertical && !beforeEdge && nearest ? box.w : 0),
            y: top + box.y + (vertical && !beforeEdge && nearest ? box.h : 0),
            w: vertical ? box.w : 2 / scale,
            h: vertical ? 2 / scaleY : box.h
        }
    };
}

function useSelectedLayoutRects(host: RefObject<HTMLDivElement | null>, canvas: RefObject<HTMLDivElement | null>,
    ids: readonly string[], scale: number, scaleY: number, layoutRevision: object, viewRevision: number) {
    const [rects, setRects] = useState<ReadonlyMap<string, Rect>>(() => new Map());
    useLayoutEffect(() => {
        const owner = host.current, root = canvas.current;
        if (!owner || !root || !ids.length) {
            setRects(previous => previous.size ? new Map() : previous);
            return;
        }
        const elements = new Map(ids.flatMap(id => {
            const element = canvasComponent(owner, id);
            return element ? [[id, element] as const] : [];
        }));
        const measure = () => {
            const origin = root.getBoundingClientRect();
            const next = new Map([...elements].map(([id, element]) => [id, elementRect(element, origin, scale, scaleY)]));
            setRects(previous => previous.size === next.size && [...next].every(([id, rect]) => {
                const old = previous.get(id);
                return old?.x === rect.x && old.y === rect.y && old.w === rect.w && old.h === rect.h;
            }) ? previous : next);
        };
        let frame = 0;
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
        };
        const geometry = new ResizeObserver(schedule);
        geometry.observe(root);
        const watched = new Set<Element>(elements.values());
        for (const element of elements.values()) {
            // 同级项自然增高时，选中项可能只移动位置。
            for (let box = parentLayoutBox(element); box && owner.contains(box); box = parentLayoutBox(box)) {
                watched.add(box);
                for (const child of box.children) if (child.getAttribute('data-layout-position') === 'flow') watched.add(child);
            }
        }
        for (const element of watched) geometry.observe(element);
        owner.addEventListener('scroll', schedule, true);
        schedule();
        return () => {
            geometry.disconnect();
            owner.removeEventListener('scroll', schedule, true);
            cancelAnimationFrame(frame);
        };
    }, [host, canvas, ids, scale, scaleY, layoutRevision, viewRevision]);
    return rects;
}

export function LayoutSelectionGeometry({ host, canvas, ids, scale, scaleY, document, viewRevision, children }: {
    host: RefObject<HTMLDivElement | null>; canvas: RefObject<HTMLDivElement | null>; ids: readonly string[];
    scale: number; scaleY: number; document: object; viewRevision: number; children: (rects: ReadonlyMap<string, Rect>) => ReactNode;
}) {
    return children(useSelectedLayoutRects(host, canvas, ids, scale, scaleY, document, viewRevision));
}
