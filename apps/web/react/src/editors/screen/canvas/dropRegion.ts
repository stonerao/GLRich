import { containerInsets, containsPoint, record, type ComponentLocation } from '@w3d/screen-core';

export function containsContainerDropPoint(location: ComponentLocation, x: number, y: number) {
    const { component, world } = location;
    if (!containsPoint(world, x, y)) return false;
    const config = record(component.containerConfig), key = component.key || component.chartConfig?.key;
    const configured = config.dropRegion;
    const insets = ['TabsContainer', 'OverlayContainer'].includes(String(key)) ? containerInsets(component) : null;
    const region = configured && typeof configured === 'object' && !Array.isArray(configured) ? record(configured)
        : insets ? { x: insets.left, y: insets.top, w: world.w - insets.left - insets.right, h: world.h - insets.top - insets.bottom } : null;
    if (!region) return true;
    const number = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const left = Math.max(0, number(region.x, 0)), top = Math.max(0, number(region.y, 0));
    const width = Math.max(0, number(region.w, world.w - left)), height = Math.max(0, number(region.h, world.h - top));
    return width > 0 && height > 0 && containsPoint({ x: world.x + left, y: world.y + top, w: width, h: height }, x, y);
}
