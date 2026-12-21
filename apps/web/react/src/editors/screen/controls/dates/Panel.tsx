import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import dayjs from 'dayjs';
import { Button, NumericField, Select } from '@w3d/ui';
import { datePanelCells, datePanelKind, datePanelMove, datePanelPage, datePanelReference, datePanelShift, datePanelUnit, datePanelValue } from './panelGeometry';

export function LegacyDatePanel({ dataset, type, disabled, choose, commitOnFirst = true, onComplete, onDismiss }: { dataset: unknown; type: string; disabled: boolean; choose: (value: number | number[] | null) => boolean; commitOnFirst?: boolean; onComplete?: () => void; onDismiss?: () => void }) {
    const kind = datePanelKind(type), range = type.endsWith('range'), reference = datePanelReference(dataset), identity = JSON.stringify([type, dataset]);
    const [cursor, setCursor] = useState(() => datePanelPage(reference, kind)), [focus, setFocus] = useState(() => datePanelUnit(reference, kind));
    const [pending, setPending] = useState<{ first: number; expected: string } | null>(null), [hover, setHover] = useState<number | null>(null);
    const root = useRef<HTMLDivElement>(null), requestedFocus = useRef(false), previous = useRef(identity);
    useEffect(() => {
        if (previous.current === identity) return;
        previous.current = identity;
        const next = datePanelUnit(reference, kind); setCursor(datePanelPage(next, kind)); setFocus(next);
    }, [identity, reference, kind]);
    const first = pending?.expected === identity ? pending.first : null, selected = (!commitOnFirst && first !== null ? [first] : Array.isArray(dataset) ? dataset : [dataset]).filter((value): value is number => typeof value === 'number').map(value => datePanelUnit(value, kind));
    const covered = first !== null && hover !== null ? [Math.min(first, hover), Math.max(first, hover)] : selected;
    const cells = datePanelCells(cursor, kind), date = dayjs(cursor), focusValue = cells.some(cell => cell.value === focus) ? focus : cells[0].value;
    useEffect(() => { if (requestedFocus.current) { root.current?.querySelector<HTMLButtonElement>('[data-date-value="' + focusValue + '"]')?.focus(); requestedFocus.current = false; } }, [cursor, focusValue]);
    const navigate = (value: number) => { setCursor(datePanelPage(value, kind)); setFocus(datePanelUnit(value, kind)); };
    const keyDown = (event: KeyboardEvent<HTMLButtonElement>, value: number) => {
        if (event.key === 'Escape') { event.stopPropagation(); setPending(null); setHover(null); onDismiss?.(); return; }
        const next = datePanelMove(value, kind, event.key);
        if (next !== undefined) { event.preventDefault(); requestedFocus.current = true; navigate(next); }
    };
    const select = (value: number) => {
        const next = datePanelValue(value, type, dataset); setFocus(value);
        if (!range) { if (choose(next)) onComplete?.(); return; }
        if (first === null && !commitOnFirst) { setPending({ first: next, expected: identity }); setHover(null); return; }
        const values = first === null ? [next, next] : [Math.min(first, next), Math.max(first, next)];
        if (choose(values)) { setPending(first === null ? { first: next, expected: JSON.stringify([type, values]) } : null); setHover(null); if (first !== null) onComplete?.(); }
    };
    const months = Array.from({ length: 12 }, (_, index) => ({ value: String(index), label: index + 1 + '月' }));
    return <div ref={root} className="screen-date-panel" data-kind={kind} onMouseLeave={() => setHover(null)}>
        <div className="screen-date-panel-header"><Button size="sm" variant="ghost" aria-label="上一个日期周期" disabled={disabled} onClick={() => navigate(datePanelShift(cursor, kind, -1))}>‹</Button>
            <NumericField aria-label="面板年份" value={kind === 'year' ? dayjs(focus).year() : date.year()} min={0} max={9999} precision={0} disabled={disabled} onValueCommit={value => { if (value !== null) navigate(date.year(value).valueOf()); }} />
            {kind === 'day' && <Select label="面板月份" value={String(date.month())} disabled={disabled} options={months} onValueChange={value => navigate(date.month(Number(value)).valueOf())} />}
            <Button size="sm" variant="ghost" aria-label="下一个日期周期" disabled={disabled} onClick={() => navigate(datePanelShift(cursor, kind, 1))}>›</Button>
        </div>
        {kind === 'day' && <div className="screen-date-panel-weekdays" aria-hidden="true">{['一', '二', '三', '四', '五', '六', '日'].map(day => <span key={day}>{day}</span>)}</div>}
        <div role="group" aria-label="日期选择面板" className="screen-date-panel-grid">
            {cells.map(cell => <Button key={cell.value} size="sm" variant="ghost" data-date-value={cell.value} data-muted={cell.muted} data-covered={covered.length === 2 && cell.value >= covered[0] && cell.value <= covered[1]} aria-label={cell.name} aria-pressed={selected.includes(cell.value)} tabIndex={cell.value === focusValue ? 0 : -1} disabled={disabled}
                onFocus={() => setFocus(cell.value)} onKeyDown={event => keyDown(event, cell.value)} onMouseEnter={() => { if (first !== null) setHover(cell.value); }} onClick={() => select(cell.value)}>{cell.label}</Button>)}
        </div>
        <div className="screen-date-panel-footer"><span role="status">{range ? first === null ? '选择开始日期' : '选择结束日期' : kind === 'year' ? date.year() + '–' + (date.year() + 11) + '年' : date.format(kind === 'day' ? 'YYYY年M月' : 'YYYY年')}</span><Button size="sm" variant="ghost" disabled={disabled} onClick={() => { if (choose(null)) { setPending(null); setHover(null); onComplete?.(); } }}>清空面板日期</Button></div>
    </div>;
}
