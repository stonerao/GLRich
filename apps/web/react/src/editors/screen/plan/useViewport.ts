import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { FloorPlan, PlanPoint, PlanRect } from './model';
import { surfacePosition } from './Surface';

export function usePlanViewport(floor: FloorPlan | undefined, interactive: boolean, unbounded = false) {
    const svg = useRef<SVGSVGElement | null>(null), [view, setView] = useState<PlanRect>({ x: 0, y: 0, w: 1, h: 1 }), [size, setSize] = useState({ w: 640, h: 480 }), [brush, setBrush] = useState<PlanRect | null>(null), [mode, setMode] = useState<'pan' | 'select' | 'add'>('pan');
    const dragged = useRef(false), gesture = useRef<{ pointer: number; start: PlanPoint; box: PlanRect; inverse: DOMMatrix; screen: PlanPoint } | null>(null);
    const fit = () => { if (floor) setView({ x: 0, y: 0, w: floor.width || 1, h: floor.height || 1 }); };
    const clamp = (box: PlanRect) => { if (floor) setView(unbounded ? box : { ...box, x: Math.max(0, Math.min(floor.width - box.w, box.x)), y: Math.max(0, Math.min(floor.height - box.h, box.y)) }); };
    const zoom = (factor: number, point: PlanPoint = [view.x + view.w / 2, view.y + view.h / 2]) => {
        if (!floor || !interactive) return;
        const w = unbounded ? view.w / factor : Math.max(floor.width / 8, Math.min(floor.width, view.w / factor));
        if (unbounded && (w < 1 || w > 30000)) return;
        const h = view.h * w / view.w;
        clamp({ x: point[0] - (point[0] - view.x) * w / view.w, y: point[1] - (point[1] - view.y) * h / view.h, w, h });
    };
    const cancel = () => { gesture.current = null; setBrush(null); };
    useEffect(() => { cancel(); fit(); }, [floor?.id, floor?.width, floor?.height]);
    useEffect(() => {
        const element = svg.current; if (!element) return;
        const resize = () => { const bounds = element.getBoundingClientRect(); setSize({ w: bounds.width, h: bounds.height }); };
        const observer = new ResizeObserver(resize); observer.observe(element); resize();
        const wheel = (event: WheelEvent) => { event.preventDefault(); event.stopPropagation(); const point = surfacePosition(element, event); if (point) zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, point); };
        element.addEventListener('wheel', wheel, { passive: false });
        return () => { observer.disconnect(); element.removeEventListener('wheel', wheel); };
    }, [svg.current, interactive, floor?.id, view.x, view.y, view.w, view.h]);
    const begin = (event: PointerEvent<SVGSVGElement>) => {
        dragged.current = false;
        if (!interactive || event.button !== 0 || mode === 'pan' && (event.target as Element).closest('[data-plan-node], [data-plan-cluster]')) return;
        const inverse = svg.current?.getScreenCTM()?.inverse(), start = surfacePosition(svg.current, event, inverse); if (!inverse || !start) return;
        gesture.current = { pointer: event.pointerId, start, box: { ...view }, inverse, screen: [event.clientX, event.clientY] }; svg.current?.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent<SVGSVGElement>) => {
        const held = gesture.current; if (!held || held.pointer !== event.pointerId) return;
        const point = surfacePosition(svg.current, event, held.inverse); if (!point) return;
        if (Math.hypot(event.clientX - held.screen[0], event.clientY - held.screen[1]) > 3) dragged.current = true;
        if (mode === 'pan') clamp({ ...held.box, x: held.box.x - point[0] + held.start[0], y: held.box.y - point[1] + held.start[1] });
        else setBrush({ x: Math.min(point[0], held.start[0]), y: Math.min(point[1], held.start[1]), w: Math.abs(point[0] - held.start[0]), h: Math.abs(point[1] - held.start[1]) });
    };
    const end = (event: PointerEvent<SVGSVGElement>) => {
        if (!gesture.current || gesture.current.pointer !== event.pointerId) return null;
        if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
        const result = brush; cancel(); return result;
    };
    const key = (event: KeyboardEvent<SVGSVGElement>, clear: () => void) => {
        if (!interactive || event.target !== svg.current) return;
        const delta = view.w * .1;
        if (event.key === 'Home') fit(); else if (event.key === '+' || event.key === '=') zoom(1.25); else if (event.key === '-') zoom(.8); else if (event.key === 'Escape') clear();
        else if (event.key.startsWith('Arrow')) clamp({ ...view, x: view.x + (event.key === 'ArrowRight' ? delta : event.key === 'ArrowLeft' ? -delta : 0), y: view.y + (event.key === 'ArrowDown' ? delta : event.key === 'ArrowUp' ? -delta : 0) }); else return;
        event.preventDefault(); event.stopPropagation();
    };
    return { svg, view, setView, size, mode, setMode, brush, setBrush, dragged, fit, zoom, begin, move, end, cancel, key };
}
