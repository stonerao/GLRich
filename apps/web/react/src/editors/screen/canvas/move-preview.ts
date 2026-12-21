import type { ComponentLocation, Rect, SnapGuide } from '@w3d/screen-core';
import { canvasComponent } from '../layout/native';

// 平移只影响选中项和辅助线，保留组件本身的 transform 和文档坐标，松手时仍由会话一次提交。
export function createMovePreview(host: HTMLElement, canvas: HTMLElement, locations: ComponentLocation[]) {
    const items = locations.map(({ component, scale }) => ({
        element: canvasComponent(host, component.id), component, scale
    }));
    const selection = canvas.querySelector<HTMLElement>(':scope > .screen-selection');
    const lines = {
        x: canvas.querySelector<HTMLElement>(':scope > .screen-guide--x')!,
        y: canvas.querySelector<HTMLElement>(':scope > .screen-guide--y')!
    };
    let drop: HTMLElement | undefined;
    function reset() {
        for (const { element } of items) if (element) element.style.translate = '';
        if (selection) selection.style.translate = '';
        lines.x.hidden = lines.y.hidden = true;
        if (drop) delete drop.dataset.dropTarget;
        drop = undefined;
    }
    function show(rects: Record<string, Rect>, dx: number, dy: number, guides: SnapGuide[], parentId?: string | null) {
        if (drop?.dataset.id !== (parentId ?? undefined)) {
            const next = parentId ? canvasComponent(host, parentId) : undefined;
            if (drop) delete drop.dataset.dropTarget;
            drop = next;
            if (drop) drop.dataset.dropTarget = 'true';
        }
        for (const { element, component, scale } of items) {
            if (!element) continue;
            const { x, y } = rects[component.id];
            element.style.translate = (x - component.attr.x) * scale.x + 'px ' + (y - component.attr.y) * scale.y + 'px';
        }
        if (selection) selection.style.translate = dx + 'px ' + dy + 'px';
        lines.x.hidden = lines.y.hidden = true;
        for (const { axis, value } of guides) {
            const line = lines[axis];
            line.style[axis === 'x' ? 'left' : 'top'] = value + 'px';
            line.hidden = false;
        }
    }
    return { show, reset };
}
