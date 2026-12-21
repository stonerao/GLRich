import { useEffect, useRef, useState } from 'react';
import { Button, Input, Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import { choiceKey, choiceLabel, selectionValues, toggleChoice, type ControlChoice } from './options';
import type { QueryValue } from '../charts/analysis/query/filterOptions';

export function ChoiceMenu({ label, value, selected, multiple, disabled, filterable, showAll, clearable, autoLoad, allLabel = '全部', items, choose, loading, error, total = items.length, loaded = items.length, asOf, retry, loadMore, open: controlledOpen, openChange, searchChange, searchValue }: {
    label: string; value: unknown; selected?: boolean; multiple?: boolean; disabled?: boolean; filterable?: boolean; showAll?: boolean; clearable?: boolean; autoLoad?: boolean; allLabel?: string;
    items: ControlChoice[]; choose: (value: QueryValue | QueryValue[] | null, selected: boolean, items: ControlChoice[]) => void;
    loading?: boolean; error?: string; total?: number; loaded?: number; asOf?: string; retry?: () => void; loadMore?: () => void; open?: boolean; openChange?: (open: boolean) => void; searchChange?: (text: string) => void; searchValue?: string;
}) {
    const [localOpen, setLocalOpen] = useState(false), waitingForMore = useRef(false), values = selectionValues(value, selected), keys = new Set(values.map(choiceKey));
    const open = controlledOpen ?? localOpen;
    useEffect(() => { if (!open || !loading) waitingForMore.current = false; }, [open, loading, items.length, total]);
    const more = () => { if (!loadMore || loading || error || waitingForMore.current) return; waitingForMore.current = true; loadMore(); };
    const text = values.map(value => items.find(item => choiceKey(item.value) === choiceKey(value))?.label || choiceLabel(value)).join('、');
    const select = (item: ControlChoice) => {
        const next = multiple ? toggleChoice(values, item.value, keys.has(choiceKey(item.value))) : item.value;
        choose(next, !multiple || (next as QueryValue[]).length > 0, items);
    };
    return <Menu open={open} onOpenChange={next => { if (controlledOpen === undefined) setLocalOpen(next); openChange?.(next); }}><MenuTrigger asChild><Button variant="secondary" className="screen-choice-trigger" disabled={disabled} aria-label={label} title={text || allLabel}><span>{text || allLabel}</span><span aria-hidden="true">⌄</span></Button></MenuTrigger>
        <MenuContent className="screen-choice-menu" aria-label={label + '候选'} onCloseAutoFocus={() => searchChange?.('')} onScroll={event => { const target = event.currentTarget; if (autoLoad && target.scrollTop + target.clientHeight >= target.scrollHeight - 16) more(); }}>
            {filterable && <Input aria-label={label + '搜索'} placeholder="搜索候选" value={searchValue} onChange={event => searchChange?.(event.target.value)} onKeyDown={event => { if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation(); }} />}
            {showAll && <MenuItem onSelect={() => choose(multiple ? [] : null, false, items)}>{allLabel}</MenuItem>}
            {clearable && !showAll && values.length > 0 && <MenuItem onSelect={() => choose(multiple ? [] : null, false, items)}>清空选择</MenuItem>}
            {items.map(item => multiple ? <MenuCheckboxItem key={choiceKey(item.value)} checked={keys.has(choiceKey(item.value))} onSelect={event => { event.preventDefault(); select(item); }}>{item.label}</MenuCheckboxItem> :
                <MenuItem key={choiceKey(item.value)} onSelect={() => select(item)} aria-selected={keys.has(choiceKey(item.value))}>{item.label}</MenuItem>)}
            {error ? <div className="screen-control-message" role="alert">{error}{retry && <Button size="sm" variant="ghost" onClick={retry}>重试</Button>}</div> : <div className="screen-control-message" role="status">{loading ? '查询中…' : loaded ? `已加载 ${loaded} / ${total} 项` : '暂无候选'}{asOf && <small>查询时间 {asOf}</small>}</div>}
            {loadMore && !error && loaded < total && <Button size="sm" disabled={loading} onClick={more}>加载更多</Button>}
        </MenuContent></Menu>;
}
