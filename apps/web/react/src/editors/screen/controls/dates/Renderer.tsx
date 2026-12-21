import { useEffect, useRef, useState, type CSSProperties } from 'react';
import dayjs from 'dayjs';
import { Button, Input } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useControl } from '../useControl';
import { useControlFilter } from '../useFilter';
import { ControlMessage } from '../Basic';
import { useControlClock, usePageVisibility } from '../clock';
import { applyCalendarInputState, resolveCalendarInput } from './calendar';
import { calendarDatePatch, calendarEventData, calendarStateKey, formattedDate, initialLegacyDate, legacyDateInputPatch, legacyDatePatch } from './model';
import { insightThemes } from '../../charts/analysis/themes';
import { CalendarPeriod } from './Period';
import { LegacyDatePanel } from './Panel';
import { LegacyDatePicker } from './Picker';

export function DateField({ value, label, type, disabled, commit }: { value: string; label: string; type: string; disabled: boolean; commit: (value: string) => void }) {
    const [draft, setDraft] = useState<string | null>(null), cancel = useRef(false);
    return <Input aria-label={label} type={type} step={type === 'datetime-local' ? 1 : undefined} value={draft ?? value} disabled={disabled} onChange={event => setDraft(event.target.value)} onInput={event => setDraft(event.currentTarget.value)}
        onBlur={event => { const current = event.currentTarget.value; if (!cancel.current && current !== value) commit(current); cancel.current = false; setDraft(null); }}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } if (event.key === 'Escape') { event.stopPropagation(); cancel.current = true; event.currentTarget.blur(); } }} />;
}
export function DateRenderer(props: ScreenRendererProps) {
    const option = props.component.option, control = useControl(props), [error, setError] = useState(''), [now, setNow] = useState(Date.now), visible = usePageVisibility(), calendar = option.rangeMode === 'calendar', type = String(option.componentInteractEventKey || 'date'), range = calendar || type.endsWith('range'), previousCalendar = useRef<string | null>(null);
    const state = calendar ? resolveCalendarInput(option, now) : null, dataset = state ? state.range : option.dataset, values = Array.isArray(dataset) ? dataset : [dataset];
    useControlFilter({ ...props.component, option: { ...option, dataset, ...(state ? { comparisonRange: state.comparisonRange } : {}) } }, patch => { control.patch(patch, 'dataset'); }, props.editing);
    const defaultKey = JSON.stringify([calendar, type, option.defaultType, option.differValue, option.differUnit]), previous = useRef(''), legacyKey = JSON.stringify(option.dataset);
    useEffect(() => { previous.current = ''; previousCalendar.current = null; }, [control.context?.scope, props.component.id, calendar, props.editing]);
    useEffect(() => {
        if (props.editing || calendar) return;
        const changed = previous.current !== defaultKey;
        previous.current = defaultKey;
        try {
            const initial = changed ? initialLegacyDate(option) : option.dataset, next = legacyDatePatch(initial, type);
            if (Object.entries(next).some(([key, value]) => JSON.stringify(option[key]) !== JSON.stringify(value))) control.patch(next, 'dataset');
            setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '日期默认值无效'); }
    }, [defaultKey, legacyKey, props.editing, control.context?.scope, props.component.id]);
    const clockEnabled = Boolean(calendar && visible && !state?.error && state?.preset !== 'custom');
    useControlClock(clockEnabled, 60000, () => setNow(Date.now()));
    useEffect(() => { if (clockEnabled) setNow(Date.now()); }, [clockEnabled, state?.zone, state?.preset]);
    const calendarKey = state ? calendarStateKey(state) : '';
    useEffect(() => {
        if (props.editing || !state) return;
        const previous = previousCalendar.current; previousCalendar.current = calendarKey;
        const next: DataRecord = { dataset: option.dataset }; applyCalendarInputState(next, state);
        const changed = Object.entries(next).some(([key, value]) => JSON.stringify(option[key]) !== JSON.stringify(value));
        if (changed && !control.patch(next, 'dataset')) return;
        if (previous !== null && previous !== calendarKey) void control.emit(calendarEventData(next, state), 'date');
    }, [calendarKey, props.editing, control.context?.scope, props.component.id]);
    const changeCalendar = (patch: DataRecord) => {
        try {
            const currentNow = Date.now(), current = { ...option, ...patch }, resolved = resolveCalendarInput(current, currentNow);
            if (resolved.error) throw Error(resolved.error);
            const next: DataRecord = { ...patch, dataset: current.dataset }; applyCalendarInputState(next, resolved);
            if (control.patch(next, 'dataset')) { previousCalendar.current = calendarStateKey(resolved); setNow(currentNow); setError(''); void control.emit(calendarEventData(next, resolved), 'date'); }
        } catch (reason) { setError(reason instanceof Error ? reason.message : '周期修改失败'); }
    };
    const inputType = calendar ? 'date' : type.includes('datetime') ? 'datetime-local' : type.includes('quarter') || type.includes('year') ? 'text' : type.includes('month') ? 'month' : 'date';
    const fieldValue = (value: unknown) => {
        if (value === null || value === undefined || value === '') return '';
        try { return calendar ? dayjs(value as number).tz(String(option.timeZone || 'Asia/Shanghai')).format('YYYY-MM-DD') : type.includes('datetime') ? dayjs(value as number).format('YYYY-MM-DDTHH:mm:ss') : formattedDate(value, type); } catch { return ''; }
    };
    const changeLegacy = (dataset: unknown) => {
        try {
            const next = legacyDatePatch(dataset, type);
            if (!control.patch(next, 'dataset')) return false;
            setError(''); void control.emit({ type: 'dateSelect', source: 'dateSelect', ...next, date: next.formattedDate, dateStart: next.formattedDateStart, dateEnd: next.formattedDateEnd, daterange: next.formattedDate, value: next.formattedDate }, 'date'); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '日期修改失败'); return false; }
    };
    const change = (text: string, index: number) => {
        try {
            if (calendar) {
                const first = index === 0 ? text : fieldValue(values[0]), last = index === 1 ? text : fieldValue(values[1]), value = text ? calendarDatePatch(option, first || last, last || first) : calendarDatePatch(option, '', '');
                changeCalendar({ rangePreset: 'custom', dataset: value.dataset }); return;
            }
            changeLegacy(legacyDateInputPatch(option.dataset, type, text, index).dataset);
        } catch (reason) { setError(reason instanceof Error ? reason.message : '日期修改失败'); }
    };
    const palette = insightThemes[String(option.themePreset) as keyof typeof insightThemes], disabled = !control.canInteract || state?.invalidZone === true, panel = !calendar && Boolean(option.isPanel);
    const style = palette ? { color: palette.text, backgroundColor: palette.background, colorScheme: option.themePreset === 'bi-light' ? 'light' : 'dark', '--mogl-bg': palette.surface, '--mogl-text': palette.text, '--mogl-text-secondary': palette.muted, '--mogl-text-muted': palette.muted, '--mogl-surface': palette.surface, '--mogl-surface-raised': palette.surface, '--mogl-surface-hover': palette.background, '--mogl-border': palette.border, '--mogl-border-strong': palette.border, '--mogl-accent': palette.accent, '--mogl-accent-subtle': palette.surface } as CSSProperties : undefined;
    return <div className={'screen-input-control screen-date-control' + (panel ? ' is-panel' : '')} data-theme={option.themePreset} style={style}>
        <DateField label={range ? '开始日期' : '日期'} value={fieldValue(values[0])} type={inputType} disabled={disabled} commit={text => change(text, 0)} />
        {range && <><span aria-hidden="true">—</span><DateField label="结束日期" value={fieldValue(values[1])} type={inputType} disabled={disabled} commit={text => change(text, 1)} /></>}
        <Button size="sm" variant="ghost" aria-label="清空日期" disabled={disabled} onClick={() => change('', 0)}>×</Button>
        {state && <CalendarPeriod option={option} state={state} disabled={!control.canInteract} style={style} edit={change => { const next = { ...option }; change(next); changeCalendar(Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== option[key]))); }} />}
        {!calendar && !panel && <LegacyDatePicker key={type} dataset={option.dataset} type={type} disabled={disabled} style={style} choose={changeLegacy} />}
        {panel && <LegacyDatePanel dataset={option.dataset} type={type} disabled={disabled} choose={changeLegacy} />}
        <ControlMessage message={control.error || error || state?.error || state?.comparisonError} />
    </div>;
}
