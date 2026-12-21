import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { readInputValue, record, type DataRecord } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { ChoiceMenu } from './ChoiceMenu';
import { useControl } from './useControl';
import { emptySingleSelectValue } from './interaction';
import { useChoices } from './useChoices';
import { useControlFilter } from './useFilter';
import { ControlMessage } from './Basic';
import { choiceKey, choiceLabel, selectionValues, toggleChoice, type ControlChoice } from './options';
import { useAssetUrls } from '../../../api/assets/provider';
import { selectMultiplicity, type QueryValue } from '../charts/analysis/query/filterOptions';
import { reconcileLocalSelect } from './settings/model';
import { cliControlOptions, useCliControlAdapter } from './cli-runtime';

export function SelectRenderer(props: ScreenRendererProps) {
    const control = useControl(props), { component } = props, option = component.option;
    const empty = option.multiple ? [] : emptySingleSelectValue(component, control.context?.scope.variables.runtime);
    const assets = useAssetUrls([String(option.bgImage || '')]);
    const dataset = option.dataset, previousField = useRef(option.filterField);
    const resetSelection = () => {
        if (props.editing) return;
        const value = empty;
        if (JSON.stringify(value) === JSON.stringify(option.selectValue) && option.filterValueSelected !== true && !option.selectedLabel) return;
        control.patch({ selectValue: value, filterValueSelected: false, selectedLabel: '' }, 'selectValue');
    };
    const [open, setOpen] = useState(false), [search, setSearch] = useState(''), [page, setPage] = useState(1), [refresh, setRefresh] = useState(0), choices = useChoices(component, open, search, page, refresh, dataset, () => { if (previousField.current === option.filterField) resetSelection(); });
    useControlFilter(component, patch => { control.patch({ ...patch, selectValue: empty }, 'selectValue'); }, props.editing);
    useEffect(() => { if (previousField.current !== option.filterField) { previousField.current = option.filterField; resetSelection(); } }, [option.filterField, props.editing]);
    useEffect(() => { setPage(1); }, [choices.contextKey]);
    const selectionKey = JSON.stringify([option.selectValue, option.multiple, option.showAll, option.filterScope, option.filterOptionsFromPage, record(option.biQuery).enabled, option.remote]);
    useEffect(() => {
        if (props.editing || props.dataState?.loading || props.dataState?.error) return;
        const next: DataRecord = { ...option, dataset }; reconcileLocalSelect(next);
        if (JSON.stringify(next.selectValue) !== JSON.stringify(option.selectValue)) {
            const value = next.selectValue === '' || next.selectValue === null ? empty : next.selectValue;
            if (JSON.stringify(value) !== JSON.stringify(option.selectValue)) control.patch({ selectValue: value, ...(option.filterValueSelected !== undefined ? { filterValueSelected: false } : {}) }, 'selectValue');
        }
    }, [dataset, selectionKey, props.editing, props.dataState?.loading, props.dataState?.error]);
    const current = readInputValue(component) as QueryValue | QueryValue[] | undefined;
    const presentation = selectMultiplicity(current, { multiple: Boolean(option.multiple), showAll: Boolean(option.showAll), selected: option.filterValueSelected === true || current !== '' && current !== null && current !== undefined });
    const selected = selectionValues(presentation.value, presentation.selected), items = [...choices.items];
    for (const value of selected) if (!items.some(item => choiceKey(item.value) === choiceKey(value))) items.push(choices.labels.get(choiceKey(value)) || { value, label: choiceLabel(value) + (choices.remote ? '（候选未加载）' : '') });
    const required = Boolean(option.required), multiple = Boolean(option.multiple);
    const changeOpen = (next: boolean) => { setOpen(next); if (!next) { setSearch(''); setPage(1); } };
    const changeSearch = (value: string) => { setSearch(value); setPage(1); };
    const nextPage = choices.nextPage;
    const prepareSelection = (value: QueryValue | QueryValue[], chosen: boolean, all: ControlChoice[]) => {
        if (!chosen && required) return;
        const values = selectionValues(value, chosen), next = chosen ? value : empty;
        const label = !chosen && !multiple && option.showAll ? String(option.allLabel || '全部') : all.filter(item => values.some(value => choiceKey(value) === choiceKey(item.value))).map(item => item.label).join('、') || values.map(choiceLabel).join('、');
        if (!control.patch({ selectValue: next, filterValueSelected: chosen, selectedLabel: label }, 'selectValue')) return;
        if (choices.remote) { setSearch(''); setPage(1); }
        return () => { void control.emit({ type: 'selectChange', source: 'selectChange', data: { value: next, label, ...(choices.remote ? { selected: chosen } : {}) }, value: next, label, name: label, oldValue: option.selectValue }, false); };
    };
    const optionsStatus = choices.error ? 'error' : choices.loading ? 'loading' : choices.ready ? 'ready' : 'unloaded';
    const invalidate = useCliControlAdapter(component.id, {
        canInteract: control.canInteract,
        state: { componentType: 'InputsSelect', selected, multiple, required,
            options: cliControlOptions(choices.remote ? choices.pageItems : items), open, optionsStatus, optionCount: choices.total,
            ...(choices.remote ? { optionsSearch: search.slice(0, 200), optionsPage: page, nextOptionsPage: open ? nextPage : null } : {}) },
        versionKey: JSON.stringify([choices.contextKey, search, page]),
        apply: command => {
            if (command.kind === 'set-options-open') {
                if (command.open === open) return 'no-change';
                changeOpen(command.open);
                return true;
            }
            if (command.kind === 'search-options') {
                if (!open || !choices.remote) return 'invalid-choice';
                if (command.search === search && page === 1) return 'no-change';
                changeSearch(command.search);
                return true;
            }
            if (command.kind === 'load-options-page') {
                if (!open || optionsStatus !== 'ready' || command.page !== nextPage) return 'invalid-choice';
                setPage(command.page);
                return true;
            }
            if (command.kind === 'clear-selection') {
                if (!selected.length) return 'no-change';
                if (required) return 'selection-required';
                const dispatch = prepareSelection(multiple ? [] : null, false, items);
                if (dispatch) changeOpen(false);
                return dispatch ?? 'not-interactable';
            }
            if (command.kind !== 'choose-option') return 'invalid-choice';
            const key = choiceKey(command.value), alreadySelected = selected.some(value => choiceKey(value) === key);
            const matches = items.filter(item => choiceKey(item.value) === key);
            if (matches.length !== 1 || command.selected && optionsStatus !== 'ready') return 'invalid-choice';
            if (alreadySelected === command.selected) return 'no-change';
            const next = multiple ? toggleChoice(selected, command.value, alreadySelected) : command.selected ? command.value : null;
            const chosen = Array.isArray(next) ? next.length > 0 : command.selected;
            if (!chosen && required) return 'selection-required';
            const dispatch = prepareSelection(next, chosen, items);
            if (dispatch && !multiple) changeOpen(false);
            return dispatch ?? 'not-interactable';
        },
    });
    return <div className="screen-input-control screen-select-control" onPointerDown={event => { if (control.canInteract) event.stopPropagation(); }} onClick={event => { if (control.canInteract) event.stopPropagation(); }} onKeyDown={event => { if (control.canInteract) event.stopPropagation(); }} data-style={option.style} style={{ fontSize: Number(option.fontSize || 12), fontWeight: String(option.fontWeight || '400'), color: String(option.textColor || 'inherit'), background: assets.urls[0] ? `url(${JSON.stringify(assets.urls[0])}) center/cover no-repeat` : String(option.bgColor || 'transparent'), '--control-border': String(option.borderColor || 'transparent'), '--control-border-width': Number(option.borderWidth || 0) + 'px', '--control-align': String(option.textAlign || 'left') } as CSSProperties}>
        <ChoiceMenu label={String(option.filterLabel || component.chartConfig?.title || '选择器')} value={presentation.value} selected={presentation.selected} multiple={Boolean(option.multiple)} disabled={!control.canInteract} filterable={choices.remote || option.filterable === true} showAll={option.showAll === true && !option.required} clearable={!option.required} autoLoad={choices.remote && option.pagination !== false} allLabel={option.showAll ? String(option.allLabel || '全部') : '请选择'}
            items={items} total={choices.total} loaded={choices.items.length} loading={choices.loading} error={choices.error} asOf={choices.asOf} retry={() => setRefresh(value => value + 1)}
            loadMore={nextPage === null ? undefined : () => setPage(nextPage)} open={open} openChange={changeOpen} searchValue={search} searchChange={changeSearch}
            choose={(value, chosen, all) => {
                const dispatch = prepareSelection(value, chosen, all);
                if (dispatch) { invalidate(); dispatch(); }
            }} /><ControlMessage message={control.error || assets.error} />
    </div>;
}
