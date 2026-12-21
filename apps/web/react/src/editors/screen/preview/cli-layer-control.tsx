import { useLayoutEffect, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { CliRuntimeLayerResult, CliRuntimeLayerVisibility } from '@w3d/contracts/schemas';
import { findComponentById, record } from '@w3d/screen-core';
import { usePageControlContext } from '../data/provider';

export type ScreenLayerControl = {
    set: (input: CliRuntimeLayerVisibility) => CliRuntimeLayerResult;
    inspect: (componentId: string) => CliRuntimeLayerResult;
};

export function renderedLayer(canvas: Element, componentId: string) {
    const selector = '.screen-component[data-id="' + CSS.escape(componentId) + '"]';
    const host = canvas.closest('.screen-canvas-host');
    return Array.from((host || canvas).querySelectorAll(selector)).find(item => host ? item.closest('.screen-canvas-host') === host : item.closest('.screen-canvas') === canvas);
}

export function CliLayerControlBinding({ root, control }: {
    root: RefObject<HTMLDivElement | null>;
    control: RefObject<ScreenLayerControl | null>;
}) {
    const page = usePageControlContext();
    const events = page?.scope.events;
    const document = page?.document;
    useLayoutEffect(() => {
        if (!events || !document) return;
        const activeCanvas = () => {
            const canvas = root.current?.querySelector('.screen-stage > .screen-canvas');
            return canvas?.isConnected && events.isActive() ? canvas : undefined;
        };
        control.current = {
            set({ componentId, visible }) {
                const canvas = activeCanvas();
                if (!canvas) return { ok: false };
                const changed = flushSync(() => events.setVisibility(componentId, visible));
                const layer = findComponentById(events.project(document), componentId);
                if (!changed || !layer || canvas !== activeCanvas()) return { ok: false };
                return { ok: true, visible: !record(layer.status).hide, mounted: Boolean(renderedLayer(canvas, componentId)) };
            },
            inspect(componentId) {
                const canvas = activeCanvas();
                if (!canvas || !findComponentById(events.project(document), componentId)) return { ok: false };
                const element = renderedLayer(canvas, componentId);
                const rect = element?.getBoundingClientRect(), host = canvas.closest('.screen-canvas-host')?.getBoundingClientRect();
                return { ok: true, mounted: Boolean(element), visible: Boolean(element?.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })),
                    ...(rect && host ? { bounds: { x: rect.left - host.left, y: rect.top - host.top, w: rect.width, h: rect.height } } : {}) };
            },
        };
        return () => { control.current = null; };
    }, [control, document, events, root]);
    return null;
}
