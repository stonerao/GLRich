import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

export interface OverviewCamera { x: number; y: number; scale: number }
const defaultCamera: OverviewCamera = { x: 0, y: 0, scale: 1 };

export function useOverviewCamera(memory: { camera: OverviewCamera | null }) {
    const viewport = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null);
    const [camera, setCamera] = useState(memory.camera || defaultCamera);
    const fitted = useRef(defaultCamera);
    const frame = useRef<number | null>(null);
    const [scrolling, setScrolling] = useState(false);
    const [panning, setPanning] = useState(false);
    const gesture = useRef<{ id: number; x: number; y: number; start: OverviewCamera } | null>(null);
    const commit = useCallback((next: OverviewCamera) => {
        memory.camera = next;
        if (frame.current === null) frame.current = requestAnimationFrame(() => {
            frame.current = null;
            if (memory.camera) setCamera(memory.camera);
        });
    }, [memory]);
    useLayoutEffect(() => () => {
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
    }, []);
    const scaleToFit = useCallback(() => {
        const host = viewport.current, content = world.current;
        if (!host || !content || !content.offsetWidth || !content.offsetHeight) return;
        const availableWidth = Math.max(1, host.clientWidth - 56), availableHeight = Math.max(1, host.clientHeight - 56);
        const scale = Math.min(availableWidth / content.offsetWidth, availableHeight / content.offsetHeight, 1.35);
        fitted.current = { x: (host.clientWidth - content.offsetWidth * scale) / 2, y: (host.clientHeight - content.offsetHeight * scale) / 2, scale };
        setCamera(fitted.current);
    }, []);

    useLayoutEffect(() => {
        const host = viewport.current, content = world.current;
        if (!host || !content) return;
        const resize = () => { if (!memory.camera) scaleToFit(); };
        const observer = new ResizeObserver(resize);
        observer.observe(host); observer.observe(content); resize();
        return () => observer.disconnect();
    }, [memory, scaleToFit]);

    const zoom = useCallback((factor: number, clientX?: number, clientY?: number) => {
        const host = viewport.current;
        if (!host) return;
        const rect = host.getBoundingClientRect(), x = clientX === undefined ? rect.width / 2 : clientX - rect.left, y = clientY === undefined ? rect.height / 2 : clientY - rect.top;
        const current = memory.camera || fitted.current;
        const scale = Math.min(4, Math.max(Math.min(.08, current.scale), current.scale * factor));
        const ratio = scale / current.scale;
        commit({ x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio, scale });
    }, [commit, memory]);

    useEffect(() => {
        const host = viewport.current;
        if (!host) return;
        let idle: number;
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            setScrolling(true);
            clearTimeout(idle);
            idle = window.setTimeout(() => setScrolling(false), 150);
            const current = memory.camera || fitted.current;
            const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1;
            if (event.ctrlKey || event.metaKey) zoom(Math.exp(-event.deltaY * unit * .002), event.clientX, event.clientY);
            else commit({ ...current, x: current.x - event.deltaX * unit, y: current.y - event.deltaY * unit });
        };
        host.addEventListener('wheel', onWheel, { passive: false });
        return () => { clearTimeout(idle); host.removeEventListener('wheel', onWheel); };
    }, [commit, memory, zoom]);

    const startPan = (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 1 && (event.button !== 0 || (event.target as Element).closest('button'))) return;
        event.preventDefault();
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: memory.camera || fitted.current };
        event.currentTarget.setPointerCapture(event.pointerId);
        setPanning(true);
    };
    const pan = (event: PointerEvent<HTMLDivElement>) => {
        const active = gesture.current;
        if (active?.id !== event.pointerId) return;
        commit({ x: active.start.x + event.clientX - active.x, y: active.start.y + event.clientY - active.y, scale: active.start.scale });
    };
    const stopPan = (event: PointerEvent<HTMLDivElement>) => {
        if (gesture.current?.id !== event.pointerId) return;
        gesture.current = null;
        setPanning(false);
    };
    return { viewport, world, camera, panning, moving: panning || scrolling, zoom, startPan, pan, stopPan, fit: () => { memory.camera = null; scaleToFit(); } };
}
