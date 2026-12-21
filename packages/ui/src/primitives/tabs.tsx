import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import * as Primitive from '@radix-ui/react-tabs';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from './button.js';
import { cx } from '../utils.js';

export const Tabs = Primitive.Root;
export function TabsList({ className, ...props }: ComponentProps<typeof Primitive.List>) {
    return <Primitive.List className={cx('mogl-tabs-list', className)} {...props} />;
}
export function TabsTrigger({ className, ...props }: ComponentProps<typeof Primitive.Trigger>) {
    return <Primitive.Trigger className={cx('mogl-tabs-trigger', className)} {...props} />;
}
export function TabsContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
    return <Primitive.Content className={cx('mogl-tabs-content', className)} {...props} />;
}

export function ScrollableTabsList({ children, orientation = 'horizontal', className, ...props }:
    ComponentProps<typeof Primitive.List> & { orientation?: 'horizontal' | 'vertical' }) {
    const list = useRef<HTMLDivElement>(null);
    const [edges, setEdges] = useState({ prev: false, next: false });
    useEffect(() => {
        const element = list.current;
        if (!element) return;
        const update = () => {
            const max = Math.max(0, element.scrollWidth - element.clientWidth);
            setEdges({ prev: orientation === 'horizontal' && element.scrollLeft > 4,
                next: orientation === 'horizontal' && element.scrollLeft < max - 4 });
        };
        const revealActive = () => {
            if (orientation !== 'horizontal') return;
            const active = element.querySelector<HTMLElement>('[data-state="active"]');
            if (!active) return;
            const bounds = element.getBoundingClientRect(), item = active.getBoundingClientRect();
            if (item.left < bounds.left) element.scrollLeft += item.left - bounds.left;
            else if (item.right > bounds.right) element.scrollLeft += item.right - bounds.right;
        };
        const observer = new ResizeObserver(update);
        observer.observe(element);
        for (const child of element.children) observer.observe(child);
        const selection = new MutationObserver(() => { revealActive(); update(); });
        selection.observe(element, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
        element.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        revealActive();
        update();
        return () => {
            observer.disconnect(); selection.disconnect();
            element.removeEventListener('scroll', update); window.removeEventListener('resize', update);
        };
    }, [children, orientation]);
    const scroll = (direction: number) => {
        const element = list.current;
        if (element) element.scrollBy({ left: direction * Math.max(120, Math.round(element.clientWidth * 0.55)), behavior: 'smooth' });
    };
    return <div className="mogl-tabs-scroll-shell" data-orientation={orientation} data-start={edges.prev || undefined} data-end={edges.next || undefined}>
        {orientation === 'horizontal' && <IconButton label="向前滚动" size="sm" variant="ghost" disabled={!edges.prev} onClick={() => scroll(-1)}><ChevronLeft size={14} /></IconButton>}
        <Primitive.List {...props} ref={list} className={cx('mogl-tabs-list', 'mogl-tabs-scroll-list', className)}>{children}</Primitive.List>
        {orientation === 'horizontal' && <IconButton label="向后滚动" size="sm" variant="ghost" disabled={!edges.next} onClick={() => scroll(1)}><ChevronRight size={14} /></IconButton>}
    </div>;
}

export interface TabItem { key: string; label: string; icon?: ReactNode; badge?: ReactNode; disabled?: boolean }
export function TabBar({ value, onValueChange, tabs, orientation = 'horizontal', label }: {
    value: string; onValueChange(value: string): void; tabs: readonly TabItem[]; orientation?: 'horizontal' | 'vertical'; label: string;
}) {
    return <Tabs value={value} onValueChange={onValueChange} orientation={orientation}>
        <ScrollableTabsList orientation={orientation} aria-label={label}>{tabs.map(tab => <TabsTrigger key={tab.key} value={tab.key} title={tab.label} disabled={tab.disabled}>
            {tab.icon && <span aria-hidden="true">{tab.icon}</span>}<span>{tab.label}</span>{tab.badge != null && <span className="mogl-tab-badge">{tab.badge}</span>}
        </TabsTrigger>)}</ScrollableTabsList>
    </Tabs>;
}
