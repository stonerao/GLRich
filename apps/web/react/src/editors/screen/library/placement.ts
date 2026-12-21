import { childLayout, containerChildInsets, insertComponent, locateComponents, type ContainerViewport, type Rect, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { subrouteViewportKey } from '../subroutes/model';

export function centerLibraryComponent(component: ScreenComponent, document: ScreenDocument) {
    const canvas = document.editCanvasConfig;
    component.attr.x = Math.max(0, Math.round((Number(canvas.width) - component.attr.w) / 2));
    component.attr.y = Math.max(0, Math.round((Number(canvas.height) - component.attr.h) / 2));
}

function fillRect(document: ScreenDocument, parentId?: string, viewports?: ReadonlyMap<string, ContainerViewport>): Rect | undefined {
    if (!parentId) {
        if (document.editCanvasConfig.layoutMode === 'flow') return;
        const { width, height } = document.editCanvasConfig;
        return { x: 0, y: 0, w: width, h: height };
    }
    const parent = locateComponents(document, viewports).find(item => item.component.id === parentId);
    if (!parent || childLayout(document.editCanvasConfig, parent.component) !== 'free') return;

    const inset = containerChildInsets(parent.component);
    const viewport = viewports?.get(parentId);
    const size = viewport && !viewport.layoutOnly ? viewport : parent.world;
    return {
        x: parent.world.x + inset.left - (viewport?.scrollLeft || 0),
        y: parent.world.y + inset.top - (viewport?.scrollTop || 0),
        w: Math.max(1, size.w - inset.left - inset.right),
        h: Math.max(1, size.h - inset.top - inset.bottom)
    };
}

export function insertLibraryComponent(document: ScreenDocument, component: ScreenComponent, parentId?: string, viewports?: ReadonlyMap<string, ContainerViewport>) {
    const key = component.key || component.chartConfig?.key;
    const rect = key === 'W3DEditor' || key === subrouteViewportKey ? fillRect(document, parentId, viewports) : undefined;
    insertComponent(document, rect ? { ...component, attr: { ...component.attr, ...rect } } : component, parentId, viewports);
}
