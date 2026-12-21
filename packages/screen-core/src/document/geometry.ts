import { selectionBounds, type ComponentLocation, type Rect } from './tree.js';

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export interface SnapGuide { axis: 'x' | 'y'; value: number }
export const intersects = (a: Rect, b: Rect) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
export const containsPoint = (rect: Rect, x: number, y: number) => x >= rect.x && y >= rect.y && x <= rect.x + rect.w && y <= rect.y + rect.h;
export function transformSelection(locations: readonly ComponentLocation[], next: Rect): Record<string, Rect> {
    const before = selectionBounds(locations);
    if (!before) return {};
    const scaleX = before.w ? next.w / before.w : 1, scaleY = before.h ? next.h / before.h : 1;
    return Object.fromEntries(locations.map(({ component, world, scale }) => [component.id, {
        x: component.attr.x + (next.x + (world.x - before.x) * scaleX - world.x) / (scale.x || 1),
        y: component.attr.y + (next.y + (world.y - before.y) * scaleY - world.y) / (scale.y || 1),
        w: Math.max(1, world.w * scaleX / (scale.x || 1)), h: Math.max(1, world.h * scaleY / (scale.y || 1))
    }]));
}
function snapAxis(edges: number[], targets: number[], tolerance: number) {
    let distance = tolerance, offset = 0, guide: number | undefined;
    for (const edge of edges) for (const target of targets) {
        const delta = target - edge;
        if (Math.abs(delta) <= distance) { distance = Math.abs(delta); offset = delta; guide = target; }
    }
    return { offset, guide };
}
export function snapMove(rect: Rect, x: number, y: number, targets: readonly Rect[], tolerance: number, grid = 0, guides: readonly SnapGuide[] = []) {
    const xTargets = [...targets.flatMap(item => [item.x, item.x + item.w / 2, item.x + item.w]), ...guides.filter(guide => guide.axis === 'x').map(guide => guide.value)];
    const yTargets = [...targets.flatMap(item => [item.y, item.y + item.h / 2, item.y + item.h]), ...guides.filter(guide => guide.axis === 'y').map(guide => guide.value)];
    const sx = snapAxis([rect.x + x, rect.x + x + rect.w / 2, rect.x + x + rect.w], xTargets, tolerance);
    const sy = snapAxis([rect.y + y, rect.y + y + rect.h / 2, rect.y + y + rect.h], yTargets, tolerance);
    const matched: SnapGuide[] = [];
    if (sx.guide !== undefined) matched.push({ axis: 'x', value: sx.guide });
    if (sy.guide !== undefined) matched.push({ axis: 'y', value: sy.guide });
    return { x: sx.guide !== undefined ? x + sx.offset : grid ? Math.round((rect.x + x) / grid) * grid - rect.x : x,
        y: sy.guide !== undefined ? y + sy.offset : grid ? Math.round((rect.y + y) / grid) * grid - rect.y : y, guides: matched };
}
export function resizeRect(rect: Rect, handle: ResizeHandle, x: number, y: number, keepAspect = false, centered = false): Rect {
    if (keepAspect && handle.length === 2 && rect.w > 0 && rect.h > 0) {
        const factor = centered ? 2 : 1;
        const changeX = (handle.includes('w') ? -x : x) * factor / rect.w;
        const changeY = (handle.includes('n') ? -y : y) * factor / rect.h;
        const scale = Math.max(1 / rect.w, 1 / rect.h, 1 + (Math.abs(changeX) >= Math.abs(changeY) ? changeX : changeY));
        const w = rect.w * scale, h = rect.h * scale;
        return { x: centered ? rect.x + (rect.w - w) / 2 : handle.includes('w') ? rect.x + rect.w - w : rect.x,
            y: centered ? rect.y + (rect.h - h) / 2 : handle.includes('n') ? rect.y + rect.h - h : rect.y, w, h };
    }
    if (centered) {
        const changeX = handle.includes('w') ? -x : handle.includes('e') ? x : 0;
        const changeY = handle.includes('n') ? -y : handle.includes('s') ? y : 0;
        const w = handle.includes('w') || handle.includes('e') ? Math.max(1, rect.w + changeX * 2) : rect.w;
        const h = handle.includes('n') || handle.includes('s') ? Math.max(1, rect.h + changeY * 2) : rect.h;
        return { x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2, w, h };
    }
    let left = rect.x, top = rect.y, right = rect.x + rect.w, bottom = rect.y + rect.h;
    if (handle.includes('w')) left = Math.min(right - 1, left + x);
    if (handle.includes('e')) right = Math.max(left + 1, right + x);
    if (handle.includes('n')) top = Math.min(bottom - 1, top + y);
    if (handle.includes('s')) bottom = Math.max(top + 1, bottom + y);
    const w = right - left, h = bottom - top;
    return { x: left, y: top, w, h };
}
