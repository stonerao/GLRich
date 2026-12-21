import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type UIEvent } from 'react';
import { cx } from '../utils.js';

export function VirtualList<T>({ items, itemHeight, itemKey, renderItem, label, className, onScroll, ref, role = 'list', overscan = 6 }: {
    items: readonly T[]; itemHeight: number; itemKey: (item: T) => string; renderItem: (item: T, index: number) => ReactNode; label: string;
    className?: string; onScroll?: (event: UIEvent<HTMLDivElement>) => void; ref?: Ref<HTMLDivElement>; role?: 'list' | 'tree'; overscan?: number;
}) {
    const viewport = useRef<HTMLDivElement>(null), [view, setView] = useState({ top: 0, height: 240 });
    useImperativeHandle(ref, () => viewport.current!, []);
    useLayoutEffect(() => {
        const target = viewport.current!;
        const measure = () => setView(previous => ({ ...previous, height: target.clientHeight, top: target.scrollTop }));
        const observer = new ResizeObserver(measure); observer.observe(target); measure(); return () => observer.disconnect();
    }, []);
    const first = Math.max(0, Math.min(items.length, Math.floor(view.top / itemHeight) - overscan)), last = Math.min(items.length, Math.ceil((view.top + view.height) / itemHeight) + overscan);
    return <div ref={viewport} className={cx('mogl-virtual-list', className)} role={role} aria-label={label} tabIndex={0}
        onScroll={event => { const top = event.currentTarget.scrollTop; setView(previous => ({ ...previous, top })); onScroll?.(event); }}
        onKeyDown={event => { const target = event.currentTarget; if (['Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) { event.preventDefault(); target.scrollTop = event.key === 'Home' ? 0 : event.key === 'End' ? target.scrollHeight : target.scrollTop + (event.key === 'PageUp' ? -1 : 1) * target.clientHeight; } }}>
        <div style={{ height: items.length * itemHeight, position: 'relative' }}>{items.slice(first, last).map((item, offset) => <div key={itemKey(item)} role={role === 'list' ? 'listitem' : 'presentation'} aria-setsize={role === 'list' ? items.length : undefined} aria-posinset={role === 'list' ? first + offset + 1 : undefined}
            style={{ position: 'absolute', top: (first + offset) * itemHeight, height: itemHeight, width: '100%' }}>{renderItem(item, first + offset)}</div>)}</div>
    </div>;
}
