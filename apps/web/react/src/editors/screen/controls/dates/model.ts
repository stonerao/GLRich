import dayjs from 'dayjs';
import quarterOfYear from 'dayjs/plugin/quarterOfYear.js';
import type { DataRecord } from '@w3d/screen-core';
import { applyCalendarInputState, calendarDayRange, calendarPresets, resolveCalendarInput } from './calendar';

dayjs.extend(quarterOfYear);
export function calendarStateKey(state: ReturnType<typeof resolveCalendarInput>) {
    return JSON.stringify([state.range, state.comparisonRange, state.zone, state.preset, state.comparison, state.error, state.comparisonError]);
}
export function calendarPresentation(state: ReturnType<typeof resolveCalendarInput>) {
    const label = (state.preset === 'last7Days' ? '近 7 日' : state.preset === 'last30Days' ? '近 30 日' : calendarPresets.find(item => item.value === state.preset)?.label || '周期') + (state.comparison === 'previousYear' ? ' · 同比' : state.comparison === 'previousPeriod' ? ' · 上期' : '');
    const description = state.error || state.zone + ' · ' + (state.start ? state.start + ' ～ ' + state.end : '全部时间') + (state.comparison !== 'none' ? ' · 比较范围 ' + (state.comparisonStart ? state.comparisonStart + ' ～ ' + state.comparisonEnd : state.comparisonError || '请先选择日期') : '');
    return { label, description };
}
export function calendarEventData(option: DataRecord, state: ReturnType<typeof resolveCalendarInput>) {
    return { type: 'dateSelect', source: 'dateSelect', dateStart: state.start, dateEnd: state.end, daterange: option.formattedDate, formattedDate: option.formattedDate, formattedDateStart: state.start, formattedDateEnd: state.end, value: option.formattedDate, dataset: state.range,
        rangePreset: state.preset, timeZone: state.zone, rangeComparison: state.comparison, comparisonRange: state.comparisonRange, comparisonDateStart: state.comparisonStart, comparisonDateEnd: state.comparisonEnd };
}
export function dateFormat(type: string) { return type.includes('datetime') ? 'YYYY-MM-DD HH:mm:ss' : type.includes('quarter') ? 'YYYY-[Q]Q' : type.includes('month') ? 'YYYY-MM' : type.includes('year') ? 'YYYY' : 'YYYY-MM-DD'; }
export function formattedDate(value: unknown, type: string) {
    if (value === null || value === undefined || value === '') return '';
    const date = dayjs(value as number); if (!date.isValid()) throw new Error('日期值无效');
    return type.includes('quarter') ? `${date.year()}-Q${date.quarter()}` : date.format(dateFormat(type));
}
export function legacyDatePatch(dataset: unknown, type: string) {
    const values = Array.isArray(dataset) ? dataset : [], start = values.length ? formattedDate(values[0], type) : '', end = values.length ? formattedDate(values[1], type) : '';
    if (values.length && (values.length !== 2 || !values.every(value => typeof value === 'number' && Number.isFinite(value)) || values[0] > values[1])) throw new Error('开始日期不能晚于结束日期');
    return { dataset, formattedDate: values.length ? start + ' ~ ' + end : formattedDate(dataset, type), formattedDateStart: start, formattedDateEnd: end };
}
export function legacyDateInputPatch(dataset: unknown, type: string, text: string, index: number) {
    const value = parseDateInput(text, type), current = Array.isArray(dataset) ? dataset : [];
    if (value === null || !type.endsWith('range')) return legacyDatePatch(value, type);
    const first = index === 0 ? value : Math.min(current[0] ?? value, value), last = index === 1 ? value : Math.max(current[1] ?? value, value);
    return legacyDatePatch([first, last], type);
}
export function parseDateInput(text: string, type: string) {
    if (!text) return null;
    const quarter = text.match(/^(\d{4})-Q([1-4])$/i);
    const date = quarter ? dayjs(`${quarter[1]}-${String((Number(quarter[2]) - 1) * 3 + 1).padStart(2, '0')}-01`) : dayjs(type.includes('year') ? text + '-01-01' : text);
    if (!date.isValid()) throw new Error('请选择有效日期');
    const unit = type.includes('quarter') ? 'quarter' : type.includes('month') ? 'month' : type.includes('year') ? 'year' : 'day';
    const normalized = type.includes('datetime') ? date : date.startOf(unit);
    if (type.includes('quarter') && !quarter || type.includes('year') && !/^\d{4}$/.test(text)) throw new Error('请输入有效的年份或季度（YYYY-Q1）');
    return normalized.valueOf();
}
export function calendarDatePatch(option: DataRecord, first: string, last: string): DataRecord {
    const day = (text: string) => { const parts = text.split('-').map(Number); if (parts.length !== 3 || !parts.every(Number.isFinite)) throw new Error('请选择有效日期'); return { year: parts[0], month: parts[1], day: parts[2] }; };
    const next: DataRecord = { ...option, rangePreset: 'custom', dataset: first && last ? calendarDayRange(day(first), day(last), String(option.timeZone || 'Asia/Shanghai')) : null };
    const state = resolveCalendarInput(next); if (state.error) throw new Error(state.error); applyCalendarInputState(next, state); return next;
}
export function initialLegacyDate(option: DataRecord, now = Date.now()) {
    if (option.defaultType === 'none') return null;
    if (option.defaultType !== 'dynamic') return option.dataset;
    const type = String(option.componentInteractEventKey || 'date'), units = Array.isArray(option.differUnit) ? option.differUnit : ['d', 'd'], values = Array.isArray(option.differValue) ? option.differValue : [0, 0];
    const at = (index: number) => { const value = dayjs(now).add(Number(values[index] || 0), units[index] as dayjs.ManipulateType); return type.includes('datetime') ? value.valueOf() : value.startOf(type.includes('quarter') ? 'quarter' : type.includes('year') ? 'year' : type.includes('month') ? 'month' : 'day').valueOf(); };
    return type.endsWith('range') ? [at(0), at(1)] : at(0);
}
