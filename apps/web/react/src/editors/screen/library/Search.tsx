import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Search } from 'lucide-react';
import { Input, Popover, PopoverAnchor, PopoverContent } from '@w3d/ui';
import { screenComponentIcon } from '../component-icons';
import { filterLibraryItems } from './Controls';
import { libraryItemKey, type LibraryItem } from './catalog';

export function LibrarySearch({ items, query, change, disabled, insert }: {
    items: LibraryItem[]; query: string; change: (value: string) => void; disabled: boolean;
    insert: (item: LibraryItem, afterInsert: () => void) => void;
}) {
    const id = useId(), anchor = useRef<HTMLLabelElement>(null), list = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false), [highlighted, setHighlighted] = useState('');
    const results = useMemo(() => query.trim() ? filterLibraryItems(items, query).filter(item => !item.disabled) : [], [items, query]);
    const expanded = open && Boolean(query.trim()), active = results.find(item => libraryItemKey(item) === highlighted) || results[0];
    const activeIndex = results.findIndex(item => item === active);
    const choose = (item: LibraryItem) => {
        if (disabled) return;
        insert(item, () => { change(''); setHighlighted(''); setOpen(false); });
    };
    const navigate = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
        if (event.key === 'Tab') { setOpen(false); return; }
        if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
        if (event.key === 'Enter' && expanded) { event.preventDefault(); event.stopPropagation(); if (active) choose(active); return; }
        if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && query.trim()) {
            event.preventDefault(); event.stopPropagation(); setOpen(true);
            if (!results.length) return;
            const next = expanded ? (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length : event.key === 'ArrowDown' ? 0 : results.length - 1;
            setHighlighted(libraryItemKey(results[next]));
        }
    };
    useEffect(() => {
        if (!expanded) return;
        const frame = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[data-highlighted]')?.scrollIntoView({ block: 'nearest' }));
        return () => cancelAnimationFrame(frame);
    }, [expanded, activeIndex, query]);
    return <Popover open={expanded} onOpenChange={setOpen}>
        <PopoverAnchor asChild><label ref={anchor} className="screen-library-search"><Search size={14} /><Input role="combobox" aria-label="搜索组件" placeholder="搜索组件、用途或关键字" autoComplete="off"
            aria-expanded={expanded} aria-controls={id} aria-autocomplete="list" aria-activedescendant={expanded && activeIndex >= 0 ? id + '-option-' + activeIndex : undefined}
            value={query} onFocus={() => setOpen(true)} onChange={event => { change(event.target.value); setHighlighted(''); setOpen(true); }} onKeyDown={navigate} /></label></PopoverAnchor>
        <PopoverContent role="presentation" className="screen-library-search-popover" align="start" onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
            onInteractOutside={event => { if (anchor.current?.contains(event.target as Node)) event.preventDefault(); }}>
            <div ref={list} id={id} role="listbox" aria-label="全组件搜索结果" className="screen-library-search-results">
                {results.map((item, index) => { const key = libraryItemKey(item), Icon = screenComponentIcon(item.key); return <button key={key} id={id + '-option-' + index} type="button" role="option" tabIndex={-1}
                    aria-selected={item === active} disabled={disabled} data-highlighted={item === active ? '' : undefined} className="screen-library-search-option"
                    onMouseDown={event => event.preventDefault()} onPointerMove={() => setHighlighted(key)} onClick={() => choose(item)}>
                    <Icon size={17} aria-hidden="true" /><span>{item.title}<small>{'categoryName' in item ? String(item.categoryName || '') : ''}</small></span>
                </button>; })}
            </div>
            <p role="status" className={results.length ? 'mogl-visually-hidden' : 'screen-library-search-empty'}>{results.length ? results.length + ' 个可添加组件' : '没有找到组件'}</p>
        </PopoverContent>
    </Popover>;
}
