import { useEffect, useId, useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { GripHorizontal, Minus } from 'lucide-react';
import { IconButton } from '../primitives/button.js';
import { cx } from '../utils.js';

export interface PanelPosition { x: number; y: number }
export interface PanelSize { width: number; height: number }
export interface FloatingPanelProps {
    title: ReactNode;
    headerActions?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    position: PanelPosition;
    onPositionChange: (position: PanelPosition) => void;
    size?: PanelSize;
    onResize?: (size: PanelSize, position: PanelPosition) => void;
    onMinimize: () => void;
    className?: string;
    active?: boolean;
    positionBoundary?: HTMLElement | null;
}

const resizeEdges = ['left', 'right', 'top', 'bottom', 'bottom-right'] as const;
type ResizeEdge = typeof resizeEdges[number];
const minimumSize = { width: 420, height: 360 };
const inset = 8;

function visibleBounds(element?: HTMLElement | null) {
    const rect = element?.getBoundingClientRect();
    return {
        left: Math.max(0, rect?.left ?? 0) + inset,
        right: Math.min(window.innerWidth, rect?.right ?? window.innerWidth) - inset,
        top: Math.max(0, rect?.top ?? 0) + inset,
        bottom: Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight) - inset
    };
}

function resizeAxis(start: number, size: number, delta: number, edge: number, minimum: number, lower: number, upper: number) {
    if (!edge) return { start, size };
    const available = Math.max(0, edge < 0 ? start + size - lower : upper - start);
    const next = Math.max(Math.min(minimum, available), Math.min(size + delta * edge, available));
    return { start: edge < 0 ? start + size - next : start, size: next };
}

type ResizeStart = { rect: DOMRect; position: PanelPosition };

export function FloatingPanel({ title, headerActions, children, footer, position, onPositionChange, size, onResize, onMinimize, className, active = true, positionBoundary }: FloatingPanelProps) {
    const id = useId();
    const panel = useRef<HTMLElement>(null);
    const drag = useRef<{ x: number; y: number; start: PanelPosition } | null>(null);
    const resize = useRef<(ResizeStart & { x: number; y: number; pointerId: number }) | null>(null);
    const limit = (next: PanelPosition) => {
        const bounds = panel.current?.getBoundingClientRect();
        const boundary = visibleBounds(positionBoundary);
        const offsetX = bounds?.width ? bounds.left - current.current.position.x : 0, offsetY = bounds?.height ? bounds.top - current.current.position.y : 0;
        return {
            x: Math.max(boundary.left - offsetX, Math.min(next.x, boundary.right - (bounds?.width || 420) - offsetX)),
            y: Math.max(boundary.top - offsetY, Math.min(next.y, boundary.bottom - (bounds?.height || 600) - offsetY))
        };
    };
    const current = useRef({ position, onPositionChange });
    current.current = { position, onPositionChange };
    useEffect(() => {
        if (!active) return;
        const fit = () => {
            const boundary = visibleBounds(positionBoundary);
            if (panel.current) {
                panel.current.style.maxWidth = Math.max(0, boundary.right - boundary.left) + 'px';
                panel.current.style.maxHeight = Math.max(0, boundary.bottom - boundary.top) + 'px';
            }
            const { position: next, onPositionChange: update } = current.current;
            const value = limit(next);
            if (value.x !== next.x || value.y !== next.y) update(value);
        };
        fit();
        const observer = positionBoundary ? new ResizeObserver(fit) : null;
        if (positionBoundary) observer?.observe(positionBoundary);
        window.addEventListener('resize', fit);
        return () => { window.removeEventListener('resize', fit); observer?.disconnect(); resize.current = null; };
    }, [active, positionBoundary]);
    const resizeFrom = ({ rect, position: start }: ResizeStart, edge: ResizeEdge, dx: number, dy: number) => {
        const bounds = visibleBounds(positionBoundary);
        const horizontal = resizeAxis(rect.left, rect.width, dx, edge === 'left' ? -1 : edge.includes('right') ? 1 : 0, minimumSize.width, bounds.left, bounds.right);
        const vertical = resizeAxis(rect.top, rect.height, dy, edge === 'top' ? -1 : edge.includes('bottom') ? 1 : 0, minimumSize.height, bounds.top, bounds.bottom);
        onResize?.(
            { width: Math.round(horizontal.size), height: Math.round(vertical.size) },
            { x: start.x + horizontal.start - rect.left, y: start.y + vertical.start - rect.top }
        );
    };
    const stopResize = (event: PointerEvent<HTMLButtonElement>) => {
        if (resize.current?.pointerId === event.pointerId) resize.current = null;
    };
    const style: CSSProperties = { left: position.x, top: position.y, width: size?.width, height: size?.height };
    return <section ref={panel} role="region" aria-labelledby={id} className={cx('mogl-floating-panel', className)} style={style}>
        <header className="mogl-floating-panel-header">
            <button className="mogl-floating-panel-handle" type="button" aria-label="移动浮窗，方向键调整位置"
                onPointerDown={event => {
                    if (event.button !== 0) return;
                    drag.current = { x: event.clientX, y: event.clientY, start: position };
                    event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={event => {
                    if (!drag.current) return;
                    onPositionChange(limit({
                        x: drag.current.start.x + event.clientX - drag.current.x,
                        y: drag.current.start.y + event.clientY - drag.current.y
                    }));
                }}
                onPointerUp={() => { drag.current = null; }}
                onPointerCancel={() => { drag.current = null; }}
                onKeyDown={event => {
                    const directions: Record<string, PanelPosition> = {
                        ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 },
                        ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 }
                    };
                    const direction = directions[event.key];
                    if (direction) { event.preventDefault(); onPositionChange(limit({ x: position.x + direction.x, y: position.y + direction.y })); }
                }}><GripHorizontal size={16} /><span id={id}>{title}</span></button>
            {headerActions}
            <IconButton label="最小化" variant="ghost" onClick={onMinimize}><Minus size={16} /></IconButton>
        </header>
        <div className="mogl-floating-panel-body">{children}</div>
        {footer && <footer className="mogl-floating-panel-footer">{footer}</footer>}
        {onResize && resizeEdges.map(edge => <button key={edge} type="button"
            className={'mogl-floating-panel-resize is-' + edge}
            aria-label={edge === 'bottom-right' ? '调整浮窗尺寸，方向键调整宽度和高度' : undefined}
            aria-hidden={edge !== 'bottom-right' || undefined} tabIndex={edge === 'bottom-right' ? 0 : -1}
            onPointerDown={event => {
                if (event.button !== 0 || !panel.current) return;
                event.preventDefault();
                resize.current = { rect: panel.current.getBoundingClientRect(), position, x: event.clientX, y: event.clientY, pointerId: event.pointerId };
                event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={event => {
                const start = resize.current;
                if (start?.pointerId === event.pointerId) resizeFrom(start, edge, event.clientX - start.x, event.clientY - start.y);
            }}
            onPointerUp={stopResize} onPointerCancel={stopResize} onLostPointerCapture={stopResize}
            onKeyDown={event => {
                if (edge !== 'bottom-right' || !panel.current) return;
                const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
                const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0;
                if (dx || dy) {
                    event.preventDefault();
                    resizeFrom({ rect: panel.current.getBoundingClientRect(), position }, edge, dx, dy);
                }
            }} />)}
    </section>;
}
