import { useId, useRef, useState, type CSSProperties } from 'react';
import { Button, Popover, PopoverAnchor, PopoverContent } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import type { EditOption } from '../../charts/Fields';
import { CalendarSettings } from '../settings/Calendar';
import type { resolveCalendarInput } from './calendar';
import { calendarPresentation } from './model';

export function CalendarPeriod({ option, state, disabled, style, edit }: { option: DataRecord; state: ReturnType<typeof resolveCalendarInput>; disabled: boolean; style?: CSSProperties; edit: EditOption }) {
    const [open, setOpen] = useState(false), id = useId(), trigger = useRef<HTMLButtonElement>(null), { label, description } = calendarPresentation(state);
    return <><Popover open={open && !disabled} onOpenChange={setOpen}><PopoverAnchor asChild><Button ref={trigger} size="sm" className="screen-calendar-period-trigger" disabled={disabled} aria-label={'周期与比较设置 · ' + state.zone} aria-haspopup="dialog" aria-expanded={open && !disabled} aria-controls={id} title={description} onClick={() => setOpen(value => !value)}>{label}</Button></PopoverAnchor>
        <PopoverContent id={id} role="dialog" aria-label={'周期与比较设置 · ' + state.zone} align="end" className="screen-calendar-period" style={style} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
            <CalendarSettings option={option} edit={edit} includeTheme={false} /><dl><dt>当前范围 · {state.zone}</dt><dd>{state.start ? state.start + ' ～ ' + state.end : '全部时间'}</dd>
                {state.comparison !== 'none' && <><dt>比较范围</dt><dd>{state.comparisonStart ? state.comparisonStart + ' ～ ' + state.comparisonEnd : state.comparisonError || '请先选择日期'}</dd></>}
            </dl>
        </PopoverContent></Popover><span className="mogl-visually-hidden" role="status">{description}</span></>;
}
