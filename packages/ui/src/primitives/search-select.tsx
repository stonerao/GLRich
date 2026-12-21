import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown } from 'lucide-react';
import { useOverlayAppearance, useOverlayZIndex, usePortalContainer } from '../provider.js';
import { cx } from '../utils.js';
import { Input } from './input.js';
import type { SelectOption } from './select.js';

export interface SearchSelectProps extends Pick<ComponentProps<'button'>, 'id' | 'disabled' | 'className' | 'aria-invalid' | 'aria-describedby'> {
    label: string;
    value: string;
    options: readonly SelectOption[];
    onValueChange: (value: string) => void;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyMessage?: string;
    normalizeSearch?: (text: string) => string;
}

const lowercase = (text: string) => text.toLocaleLowerCase();

export function SearchSelect({ label, value, options, onValueChange, placeholder = '请选择', searchPlaceholder = '搜索选项', emptyMessage = '没有匹配选项', normalizeSearch = lowercase, disabled, className, id,
    'aria-invalid': invalid, 'aria-describedby': description }: SearchSelectProps) {
    const listId = useId(), input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), tabbing = useRef(false);
    const container = usePortalContainer(), zIndex = useOverlayZIndex(), appearance = useOverlayAppearance();
    const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [highlighted, setHighlighted] = useState('');
    const search = normalizeSearch(query.trim());
    const filtered = options.filter(option => normalizeSearch(option.label).includes(search));
    const enabled = filtered.filter(option => !option.disabled);
    const active = enabled.find(option => option.value === highlighted) || enabled.find(option => option.value === value) || enabled[0];
    const activeIndex = filtered.findIndex(option => option.value === active?.value);
    const selected = options.find(option => option.value === value);
    function changeOpen(next: boolean) {
        setOpen(next);
        if (next) { setQuery(''); setHighlighted(value); }
    }
    function choose(option: SelectOption) {
        if (disabled || option.disabled) return;
        if (option.value !== value) onValueChange(option.value);
        changeOpen(false);
    }
    function navigate(event: KeyboardEvent<HTMLInputElement>) {
        if (event.nativeEvent.isComposing || event.keyCode === 229) { event.stopPropagation(); return; }
        if (event.key === 'Tab') {
            // 回到触发器后交给浏览器处理原表单顺序，浮层关闭时保留新的焦点。
            event.stopPropagation(); tabbing.current = true; changeOpen(false);
            trigger.current?.focus({ preventScroll: true });
        }
        if (event.key === 'Enter') {
            event.preventDefault(); event.stopPropagation();
            if (active) choose(active);
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); event.stopPropagation();
            if (!enabled.length) return;
            const index = enabled.findIndex(option => option.value === active?.value);
            const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length;
            setHighlighted(enabled[next]?.value || '');
        }
    }
    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    useEffect(() => {
        if (!open) return;
        // 等 Portal 完成首次挂载和定位，再把高亮选项滚入列表可见区。
        const frame = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[data-highlighted]')?.scrollIntoView({ block: 'nearest' }));
        return () => cancelAnimationFrame(frame);
    }, [open, query, activeIndex, active?.value, options]);
    return <Popover.Root open={open && !disabled} onOpenChange={changeOpen}>
        <Popover.Trigger asChild><button ref={trigger} type="button" id={id} role="combobox" aria-label={label} aria-expanded={open && !disabled} aria-controls={listId} aria-haspopup="listbox"
            aria-invalid={invalid} aria-describedby={description} disabled={disabled} className={cx('mogl-select-trigger', className)}
            onKeyDown={event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault(); event.stopPropagation(); changeOpen(true);
                    if (event.key === 'ArrowUp') setHighlighted(options.filter(option => !option.disabled).at(-1)?.value || '');
                }
            }}><span className="mogl-search-select-value">{selected?.label || value || placeholder}</span><ChevronDown size={14} aria-hidden="true" /></button></Popover.Trigger>
        <Popover.Portal container={container}><Popover.Content role="presentation" className="mogl-search-select-content" sideOffset={4} align="start" collisionPadding={12} style={{ ...appearance, zIndex }}
            onOpenAutoFocus={event => { event.preventDefault(); input.current?.focus(); }}
            onCloseAutoFocus={event => { if (tabbing.current) { event.preventDefault(); tabbing.current = false; } }}>
            <Input ref={input} role="combobox" aria-label={'搜索' + label} aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? listId + '-option-' + activeIndex : undefined} placeholder={searchPlaceholder} autoComplete="off" spellCheck={false}
                value={query} onChange={event => { setQuery(event.target.value); setHighlighted(''); }} onKeyDown={navigate} />
            <div ref={list} id={listId} role="listbox" aria-label={label} className="mogl-search-select-list">
                {filtered.map((option, index) => <button key={option.value} id={listId + '-option-' + index} type="button" role="option" tabIndex={-1}
                    aria-selected={option.value === value} disabled={disabled || option.disabled} data-disabled={option.disabled ? '' : undefined}
                    data-highlighted={option.value === active?.value ? '' : undefined} className="mogl-select-item mogl-search-select-option"
                    onMouseDown={event => event.preventDefault()} onPointerMove={() => { if (!option.disabled) setHighlighted(option.value); }} onClick={() => choose(option)}>
                    <span>{option.label}</span>{option.value === value && <Check size={14} aria-hidden="true" />}
                </button>)}
            </div>
            <p role="status" className={filtered.length ? 'mogl-visually-hidden' : 'mogl-search-select-empty'}>{filtered.length ? filtered.length + ' 个选项' : emptyMessage}</p>
        </Popover.Content></Popover.Portal>
    </Popover.Root>;
}
