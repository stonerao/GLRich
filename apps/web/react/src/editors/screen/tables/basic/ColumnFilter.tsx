import { useEffect, useId, useRef, useState } from 'react';
import { Button, Checkbox, Popover, PopoverAnchor, PopoverContent, RadioGroup } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { Filter } from 'lucide-react';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { runTableRender, tableCellNode } from './cell-render';
import { HeaderControl } from './HeaderControl';
import { basicFieldFilter, matchesBasicFieldFilter } from './column-filter-mode';

export type ColumnFilterValue = string | number;
export type ColumnFilters = Record<string, ColumnFilterValue[]>;

function values(value: unknown): ColumnFilterValue[] {
    return value == null ? [] : (Array.isArray(value) ? value : [value]) as ColumnFilterValue[];
}

export function activeColumnFilter(column: DataRecord, key: string, filters: ColumnFilters): ColumnFilterValue[] {
    if (column.filterOptionValues !== undefined) return values(column.filterOptionValues);
    if (column.filterOptionValue !== undefined) return values(column.filterOptionValue);
    if (Object.hasOwn(filters, key)) return filters[key];
    return values(column.defaultFilterOptionValues !== undefined ? column.defaultFilterOptionValues : column.defaultFilterOptionValue);
}

export function matchesColumnFilters(original: DataRecord, columns: { key: string }[], dimensions: DataRecord[], filters: ColumnFilters, projected = original): boolean {
    return columns.every((column, index) => {
        const dimension = dimensions[index], selected = activeColumnFilter(dimension, column.key, filters);
        if (!selected.length) return true;
        const mode = (dimension as DataRecord & { [basicFieldFilter]?: 'exact' | 'contains' })[basicFieldFilter];
        if (mode) return selected.some(value => matchesBasicFieldFilter(legacyFieldValue(projected, column.key), value, mode));
        const filter = dimension.filter === 'default' ? (value: ColumnFilterValue) => String(legacyFieldValue(projected, column.key)).includes(String(value)) : dimension.filter;
        if (typeof filter !== 'function') return true;
        const match = (value: ColumnFilterValue) => Boolean(filter(value, original));
        return dimension.filterMode === 'and' ? selected.every(match) : selected.some(match);
    });
}

export function ColumnFilter({ label, column, selected, disabled, change }: { label: string; column: DataRecord; selected: ColumnFilterValue[]; disabled: boolean; change: (values: ColumnFilterValue[]) => void }) {
    const [open, setOpen] = useState(false), [draft, setDraft] = useState<ColumnFilterValue[]>(selected), id = useId(), trigger = useRef<HTMLButtonElement>(null), customTrigger = useRef<HTMLSpanElement>(null), outside = useRef(false);
    const options = (Array.isArray(column.filterOptions) ? column.filterOptions : []).map(record).map(option => ({ label: String(option.label), value: option.value as ColumnFilterValue })), multiple = column.filterMultiple !== false;
    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
    const updateOpen = (next: boolean) => { if (next) { setDraft(selected); outside.current = false; } setOpen(next); };
    const shown = open && !disabled, renderer = typeof column.renderFilter === 'function' ? column.renderFilter : column.renderFilterIcon, menu = column.renderFilterMenu;
    const icon = typeof renderer === 'function' ? tableCellNode(runTableRender(() => renderer({ active: selected.length > 0, show: shown }))) : null;
    return <Popover open={open && !disabled} onOpenChange={updateOpen}><PopoverAnchor asChild>
        {typeof renderer === 'function' ? <HeaderControl ref={customTrigger} label={'筛选 ' + label} disabled={disabled} activate={() => updateOpen(!open)} aria-haspopup="dialog" aria-expanded={shown} aria-pressed={selected.length > 0} aria-controls={id}>{icon}</HeaderControl> :
            <Button ref={trigger} size="sm" variant="ghost" className="screen-table-filter-trigger" data-runtime-control disabled={disabled} aria-label={'筛选 ' + label} aria-haspopup="dialog" aria-expanded={shown} aria-pressed={selected.length > 0} aria-controls={id} onClick={() => updateOpen(!open)}><Filter size={14} aria-hidden="true" /></Button>}
    </PopoverAnchor><PopoverContent id={id} role="dialog" aria-label={'筛选 ' + label} className="screen-table-filter-menu" data-runtime-control onInteractOutside={() => { outside.current = true; }} onCloseAutoFocus={event => { event.preventDefault(); if (!disabled && !outside.current) (customTrigger.current || trigger.current)?.focus({ preventScroll: true }); outside.current = false; }}>
        {typeof menu === 'function' ? shown && tableCellNode(runTableRender(() => menu({ hide: () => updateOpen(false) }))) : <>{multiple ? <div className="screen-table-filter-options" role="group" aria-label={label + '筛选选项'}>{options.map((option, index) => <label key={index}>
            <Checkbox aria-label={option.label} checked={draft.some(value => Object.is(value, option.value))} onCheckedChange={checked => setDraft(current => checked === true ? [...current, option.value] : current.filter(value => !Object.is(value, option.value)))} />{option.label}
        </label>)}</div> : <div className="screen-table-filter-options"><RadioGroup label={label + '筛选选项'} value={draft[0]} options={options} onValueChange={value => setDraft([value])} /></div>}
        <div className="screen-table-filter-actions"><Button size="sm" variant="ghost" onClick={() => { change([]); setOpen(false); }}>清除</Button><Button size="sm" variant="primary" onClick={() => { change(draft); setOpen(false); }}>确定</Button></div></>}
    </PopoverContent></Popover>;
}
