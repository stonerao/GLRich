import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Popover, PopoverAnchor, PopoverContent, VirtualList } from '@w3d/ui';

export function QuickJump({ direction, target, count, disabled, change }: { direction: 'backward' | 'forward'; target: number; count: number; disabled: boolean; change: (value: number) => void }) {
    const [open, setOpen] = useState(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), id = useId();
    const start = direction === 'backward' ? 2 : target, end = direction === 'backward' ? target : count - 1;
    const pages = useMemo(() => open ? Array.from({ length: end - start + 1 }, (_, index) => start + index) : [], [open, start, end]);
    const clear = () => clearTimeout(timer.current);
    const schedule = (next: boolean) => { clear(); timer.current = setTimeout(() => setOpen(next), next ? 200 : 150); };
    const close = () => { clear(); setOpen(false); };
    useEffect(() => () => clearTimeout(timer.current), []);
    const label = direction === 'backward' ? '向前快速跳页' : '向后快速跳页';
    return <Popover open={open && !disabled} onOpenChange={setOpen}><PopoverAnchor asChild><Button size="sm" variant="ghost" aria-label={label} aria-haspopup="dialog" aria-expanded={open && !disabled} aria-controls={id} disabled={disabled}
        onPointerEnter={event => { if (event.pointerType !== 'touch') schedule(true); }} onPointerLeave={() => schedule(false)}
        onClick={() => { close(); change(target); }} onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); clear(); setOpen(true); requestAnimationFrame(() => document.getElementById(id)?.querySelector<HTMLElement>('[role="list"]')?.focus()); }
            if (event.key === 'Escape') close();
        }}>…</Button></PopoverAnchor>
        <PopoverContent id={id} role="dialog" aria-label={label + '列表'} className="screen-pagination-jump" onPointerEnter={clear} onPointerLeave={() => schedule(false)} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
            <VirtualList className="screen-pagination-jump-list" items={pages} itemHeight={32} itemKey={String} label={label + '候选页'} renderItem={page => <Button size="sm" variant="ghost" onClick={() => { close(); change(page); }}>{page}</Button>} />
        </PopoverContent>
    </Popover>;
}
