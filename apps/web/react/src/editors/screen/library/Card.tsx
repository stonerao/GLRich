import { useEffect, useRef, useState, type DragEventHandler, type ReactNode } from 'react';
import { Button, Popover, PopoverAnchor, PopoverContent } from '@w3d/ui';
import { describeLibraryItem, type LibraryItem } from './catalog';
import { LibraryThumbnail } from './Thumbnail';

export function LibraryCard({ item, selected, disabled, select, insert, onDragStart, children, className = '', label = item.title }: {
    item: LibraryItem;
    selected: boolean;
    disabled: boolean;
    select: () => void;
    insert: () => void;
    onDragStart: DragEventHandler<HTMLButtonElement>;
    children?: ReactNode;
    className?: string;
    label?: string;
}) {
    const [open, setOpen] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const clearTimer = () => clearTimeout(timer.current);
    const close = () => { clearTimer(); setOpen(false); };
    const schedule = (value: boolean) => {
        clearTimer();
        timer.current = setTimeout(() => setOpen(value), value ? 200 : 150);
    };
    useEffect(() => () => clearTimeout(timer.current), []);
    return <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverAnchor asChild><div className="screen-library-card-wrap" onPointerEnter={event => { if (event.pointerType !== 'touch') schedule(true); }} onPointerLeave={() => schedule(false)}>
            <button type="button" className={'screen-library-card ' + className} aria-label={label} aria-pressed={selected} draggable={!disabled} disabled={disabled}
                onClick={select} onDoubleClick={() => { close(); insert(); }}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); close(); insert(); } }}
                onDragStart={event => { close(); select(); onDragStart(event); }}>
                <LibraryThumbnail item={item} /><span>{item.title}</span>{children}
            </button>
        </div></PopoverAnchor>
        <PopoverContent className="screen-library-hover" side="right" aria-label={item.title + '快捷操作'} onPointerEnter={clearTimer} onPointerLeave={() => schedule(false)}
            onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}>
            <strong>{item.title}</strong><p>{open && describeLibraryItem(item).purpose}</p>
            <Button size="sm" disabled={disabled} aria-label={'添加' + item.title} onClick={() => { close(); insert(); }}>添加</Button>
        </PopoverContent>
    </Popover>;
}
