import { memo, useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { SnapGuide } from '@w3d/screen-core';
import './rulers.css';

type Axis = 'x' | 'y';
interface Guide { id: number; axis: Axis; value: number }
interface Viewport { width: number; height: number; left: number; top: number; originX: number; originY: number }

function marks(length: number, origin: number, scale: number) {
    const step = [2, 5, 10, 20, 40, 100, 200].find(value => value * scale >= 6) ?? 200;
    const first = Math.floor(-origin / scale / step) * step, last = Math.ceil((length - origin) / scale / step) * step;
    const result: { value: number; position: number; major: boolean }[] = [];
    for (let value = first; value <= last; value += step) result.push({ value, position: origin + value * scale, major: value % (step * 10) === 0 });
    return result;
}

const RulerTicks = memo(function RulerTicks({ axis, length, origin, scale }: { axis: Axis; length: number; origin: number; scale: number }) {
    const ticks = marks(length, origin, scale);
    return axis === 'x' ? <svg width={length} height="20" aria-hidden="true">{ticks.map(mark => <g key={mark.value}>
        <line x1={mark.position} x2={mark.position} y1="0" y2={mark.major ? 11 : 5} />
        {mark.major && <text x={mark.position + 3} y="16">{mark.value}</text>}
    </g>)}</svg> : <svg width="20" height={length} aria-hidden="true">{ticks.map(mark => <g key={mark.value}>
        <line y1={mark.position} y2={mark.position} x1="0" x2={mark.major ? 11 : 5} />
        {mark.major && <text transform={'translate(16 ' + (mark.position - 3) + ') rotate(-90)'}>{mark.value}</text>}
    </g>)}</svg>;
});

export const CanvasRulers = memo(function CanvasRulers({ host, canvas, scale, width, height, panOffset, identity, onGuidesChange }: {
    host: RefObject<HTMLDivElement | null>; canvas: RefObject<HTMLDivElement | null>; scale: number; width: number; height: number;
    panOffset: { x: number; y: number }; identity: object; onGuidesChange: (guides: readonly SnapGuide[]) => void;
}) {
    const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0, left: 0, top: 0, originX: 0, originY: 0 });
    const [guides, setGuides] = useState<Guide[]>([]), [visible, setVisible] = useState(true), [indicator, setIndicator] = useState<{ axis: Axis; value: number } | null>(null);
    const nextId = useRef(0), drag = useRef<{ id: number; axis: Axis; pointerId: number; start: number; value: number } | null>(null);
    useLayoutEffect(() => { setGuides([]); setVisible(true); setIndicator(null); drag.current = null; }, [identity]);
    useLayoutEffect(() => { onGuidesChange(visible ? guides : []); }, [guides, visible, onGuidesChange]);
    const measure = useCallback(() => {
        const element = host.current, target = canvas.current;
        if (!element || !target) return;
        const bounds = element.getBoundingClientRect(), artboard = target.getBoundingClientRect();
        const next = { width: element.clientWidth, height: element.clientHeight, left: element.scrollLeft, top: element.scrollTop,
            originX: artboard.left - bounds.left - element.clientLeft, originY: artboard.top - bounds.top - element.clientTop };
        setViewport(previous => Object.keys(next).every(key => previous[key as keyof Viewport] === next[key as keyof Viewport]) ? previous : next);
    }, [host, canvas]);
    useLayoutEffect(() => {
        const element = host.current, target = canvas.current;
        if (!element || !target) return;
        const observer = new ResizeObserver(measure); observer.observe(element); observer.observe(target);
        element.addEventListener('scroll', measure, { passive: true }); window.addEventListener('resize', measure);
        return () => { observer.disconnect(); element.removeEventListener('scroll', measure); window.removeEventListener('resize', measure); };
    }, [host, canvas, measure]);
    useLayoutEffect(measure, [measure, scale, width, height, panOffset]);
    const valueAt = (axis: Axis, clientX: number, clientY: number) => {
        const bounds = canvas.current!.getBoundingClientRect();
        return Math.round(axis === 'x' ? (clientX - bounds.left) / scale : (clientY - bounds.top) / scale);
    };
    const add = (axis: Axis, clientX: number, clientY: number) => {
        const id = nextId.current++, value = valueAt(axis, clientX, clientY);
        setGuides(previous => [...previous, { id, axis, value }]);
    };
    const update = (id: number, value: number) => setGuides(previous => previous.map(guide => guide.id === id ? { ...guide, value } : guide));
    const remove = (id: number) => setGuides(previous => previous.filter(guide => guide.id !== id));
    const start = (event: PointerEvent<HTMLDivElement>, guide: Guide) => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        drag.current = { id: guide.id, axis: guide.axis, pointerId: event.pointerId, start: guide.axis === 'x' ? event.clientX : event.clientY, value: guide.value }; event.currentTarget.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent<HTMLDivElement>) => {
        const current = drag.current;
        if (current?.pointerId === event.pointerId) {
            const position = current.axis === 'x' ? event.clientX : event.clientY;
            update(current.id, Math.round(current.value + (position - current.start) / scale));
        }
    };
    const finish = (event: PointerEvent<HTMLDivElement>) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        const bounds = host.current!.getBoundingClientRect(), position = current.axis === 'x' ? event.clientX : event.clientY;
        const min = current.axis === 'x' ? bounds.left : bounds.top, max = current.axis === 'x' ? bounds.right : bounds.bottom;
        if (position < min || position > max) remove(current.id);
        drag.current = null;
    };
    const keyMove = (event: KeyboardEvent<HTMLDivElement>, guide: Guide) => {
        const negative = guide.axis === 'x' ? 'ArrowLeft' : 'ArrowUp', positive = guide.axis === 'x' ? 'ArrowRight' : 'ArrowDown';
        if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); event.stopPropagation(); remove(guide.id); }
        else if (event.key === negative || event.key === positive) { event.preventDefault(); event.stopPropagation(); update(guide.id, guide.value + (event.key === negative ? -1 : 1) * (event.shiftKey ? 10 : 1)); }
    };
    return <div className="screen-rulers" role="group" aria-label="画布标尺" data-runtime-control style={{ left: viewport.left, top: viewport.top, width: viewport.width, height: viewport.height }}>
        {indicator && <div className={'screen-ruler-indicator screen-ruler-indicator--' + indicator.axis} aria-hidden="true"
            style={indicator.axis === 'x' ? { left: viewport.originX + indicator.value * scale } : { top: viewport.originY + indicator.value * scale }}><span>{indicator.value}</span></div>}
        {visible && guides.map(guide => <div key={guide.id} className={'screen-ruler-guide screen-ruler-guide--' + guide.axis}
            style={guide.axis === 'x' ? { left: viewport.originX + guide.value * scale } : { top: viewport.originY + guide.value * scale }}>
            <div className="screen-ruler-guide-hit" role="slider" tabIndex={0} aria-label={(guide.axis === 'x' ? '竖直' : '水平') + '参考线'} aria-valuenow={guide.value} aria-orientation={guide.axis === 'x' ? 'horizontal' : 'vertical'}
                aria-valuemin={Math.min(guide.value, Math.floor(-(guide.axis === 'x' ? viewport.originX : viewport.originY) / scale))}
                aria-valuemax={Math.max(guide.value, Math.ceil(((guide.axis === 'x' ? viewport.width : viewport.height) - (guide.axis === 'x' ? viewport.originX : viewport.originY)) / scale))}
                onPointerDown={event => start(event, guide)} onPointerMove={move} onPointerUp={finish} onPointerCancel={() => { drag.current = null; }} onKeyDown={event => keyMove(event, guide)} />
            <button type="button" className="screen-ruler-delete" aria-label={'删除' + (guide.axis === 'x' ? '竖直' : '水平') + '参考线 ' + guide.value}
                onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); remove(guide.id); }}>×</button>
            <span className="screen-ruler-value">{guide.value}</span>
        </div>)}
        <button type="button" className="screen-ruler-axis screen-ruler-axis--horizontal" aria-label="水平标尺，单击添加竖直参考线"
            onPointerDown={event => event.stopPropagation()} onPointerMove={event => setIndicator({ axis: 'x', value: valueAt('x', event.clientX, event.clientY) })} onPointerLeave={() => setIndicator(null)}
            onClick={event => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); add('x', event.detail ? event.clientX : rect.left + rect.width / 2, event.clientY); }}>
            <RulerTicks axis="x" length={viewport.width} origin={viewport.originX} scale={scale} />
        </button>
        <button type="button" className="screen-ruler-axis screen-ruler-axis--vertical" aria-label="垂直标尺，单击添加水平参考线"
            onPointerDown={event => event.stopPropagation()} onPointerMove={event => setIndicator({ axis: 'y', value: valueAt('y', event.clientX, event.clientY) })} onPointerLeave={() => setIndicator(null)}
            onClick={event => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); add('y', event.clientX, event.detail ? event.clientY : rect.top + rect.height / 2); }}>
            <RulerTicks axis="y" length={viewport.height} origin={viewport.originY} scale={scale} />
        </button>
        <button type="button" className="screen-ruler-toggle" aria-label={visible ? '隐藏参考线' : '显示参考线'} aria-pressed={visible} onPointerDown={event => event.stopPropagation()}
            onClick={event => { event.stopPropagation(); setVisible(value => !value); }}>{visible ? <Eye size={13} /> : <EyeOff size={13} />}</button>
    </div>;
});
