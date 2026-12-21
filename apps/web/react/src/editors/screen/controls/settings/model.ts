import { record, type DataRecord } from '@w3d/screen-core';
import { selectDataset } from '../selectSource';
import { selectMultiplicity, type QueryValue } from '../../charts/analysis/query/filterOptions';

export function reconcileLocalSelect(option: DataRecord) {
    if (option.filterOptionsFromPage || record(option.biQuery).enabled || option.remote) return;
    const dataset = selectDataset(option.dataset, Boolean(option.filterScope), false), items = Array.isArray(dataset) ? [...dataset] : [];
    if (option.showAll) items.unshift({ label: option.allLabel || '全部', value: '' });
    const hasValue = (value: unknown) => items.some(item => {
        const candidate = record(item).value;
        return candidate === value || !option.filterScope && candidate != null && value != null && String(candidate) === String(value);
    });
    const current = option.selectValue;
    if (option.multiple) {
        const values = Array.isArray(current) ? current : [], valid = values.filter(hasValue);
        if (valid.length !== values.length) option.selectValue = valid;
    } else if (current === '' ? !option.showAll && !hasValue(current) : current != null && !hasValue(current)) option.selectValue = option.showAll ? '' : null;
}

export function setSelectMultiplicity(option: DataRecord, multiple: boolean) {
    const value = option.selectValue as QueryValue | QueryValue[] | undefined;
    const selected = option.filterValueSelected === true || value !== '' && value !== null && value !== undefined;
    const next = selectMultiplicity(value, { multiple, showAll: Boolean(option.showAll), selected });
    option.multiple = multiple; option.selectValue = next.value;
    if (option.filterValueSelected !== undefined || option.filterOptionsFromPage || record(option.biQuery).enabled) option.filterValueSelected = next.selected;
    if (!next.selected) option.selectedLabel = '';
}

export function changeControlOption(option: DataRecord, index: number, key: 'label' | 'value', value: string) {
    const row = Array.isArray(option.dataset) ? option.dataset[index] : undefined;
    if (!row || typeof row !== 'object') throw Error('候选已变化，请重新打开选项编辑器');
    record(row)[key] = value;
}

export function setDateMode(option: DataRecord, mode: string) {
    option.rangeMode = mode;
    if (mode === 'calendar') {
        option.componentInteractEventKey = 'daterange';
        option.defaultType = 'static';
        if (!Array.isArray(option.dataset)) option.dataset = null;
    }
}

export function setLegacyDateType(option: DataRecord, type: string, now = Date.now()) {
    option.componentInteractEventKey = type;
    option.dataset = type.endsWith('range') ? [now, now] : now;
}

export function setLegacyDateDefault(option: DataRecord, type: string, now = Date.now()) {
    option.defaultType = type;
    if (type === 'static') setLegacyDateType(option, String(option.componentInteractEventKey || 'date'), now);
    else option.dataset = null;
}

export function buttonTextPaint(option: DataRecord, hover = false) {
    const key = hover ? 'hoverTextColor' : 'textColor', end = String(option[key + 'End'] || '');
    return end.trim() ? { type: 'linear', angle: option[key + 'Angle'] || 90, colorStops: [{ offset: 0, color: option[key] }, { offset: 1, color: end }] } : option[key];
}

export function syncButtonHover(option: DataRecord) {
    option.activeTextColor = option.hoverTextColor;
    option.activeBgColor = option.hoverBgColor;
    option.activeBorderColor = option.hoverBorderColor;
}

export function setButtonTextPaint(option: DataRecord, value: unknown, hover = false) {
    const key = hover ? 'hoverTextColor' : 'textColor', paint = record(value);
    if (typeof value === 'string') {
        option[key] = value; option[key + 'End'] = '';
        if (hover) { option.activeTextColor = value; option.activeTextColorEnd = ''; }
    } else if (paint.type === 'linear' && Array.isArray(paint.colorStops)) {
        option[key] = record(paint.colorStops[0]).color || '';
        option[key + 'End'] = record(paint.colorStops[1]).color || '';
        option[key + 'Angle'] = paint.angle || 90;
        if (hover) { option.activeTextColor = option[key]; option.activeTextColorEnd = option[key + 'End']; option.activeTextColorAngle = option[key + 'Angle']; }
    }
}
