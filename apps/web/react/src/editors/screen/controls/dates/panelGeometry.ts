import dayjs from 'dayjs';

export type DatePanelKind = 'day' | 'month' | 'year' | 'quarter';
export const datePanelKind = (type: string): DatePanelKind => type.includes('quarter') ? 'quarter' : type.includes('year') ? 'year' : type.includes('month') ? 'month' : 'day';
export function datePanelReference(dataset: unknown, now = Date.now()) {
    const value = Array.isArray(dataset) ? dataset[0] : dataset;
    return typeof value === 'number' && dayjs(value).isValid() ? value : now;
}
export function datePanelUnit(value: number, kind: DatePanelKind) {
    const date = dayjs(value);
    return kind === 'quarter' ? date.month(Math.floor(date.month() / 3) * 3).startOf('month').valueOf() : date.startOf(kind === 'day' ? 'day' : kind).valueOf();
}
export function datePanelPage(value: number, kind: DatePanelKind) {
    const date = dayjs(value);
    return kind === 'day' ? date.startOf('month').valueOf() : kind === 'year' ? date.year(Math.floor(date.year() / 12) * 12).startOf('year').valueOf() : date.startOf('year').valueOf();
}
export function datePanelShift(value: number, kind: DatePanelKind, direction: number) {
    return dayjs(value).add(direction * (kind === 'year' ? 12 : 1), kind === 'day' ? 'month' : 'year').valueOf();
}
export function datePanelCells(value: number, kind: DatePanelKind) {
    const page = dayjs(datePanelPage(value, kind)), first = kind === 'day' ? page.subtract((page.day() + 6) % 7, 'day') : page;
    const count = kind === 'day' ? 42 : kind === 'quarter' ? 4 : 12;
    return Array.from({ length: count }, (_, index) => {
        const date = first.add(index * (kind === 'quarter' ? 3 : 1), kind === 'day' ? 'day' : kind === 'year' ? 'year' : 'month');
        const label = kind === 'day' ? String(date.date()) : kind === 'month' ? date.month() + 1 + '月' : kind === 'year' ? String(date.year()) : '第' + (index + 1) + '季度';
        const name = kind === 'day' ? date.format('YYYY年M月D日') : kind === 'month' ? date.format('YYYY年M月') : kind === 'year' ? date.format('YYYY年') : date.year() + '年第' + (index + 1) + '季度';
        return { value: date.valueOf(), label, name, muted: kind === 'day' && date.month() !== page.month() };
    });
}
export function datePanelMove(value: number, kind: DatePanelKind, key: string) {
    if (key === 'PageUp' || key === 'PageDown') return datePanelShift(value, kind, key === 'PageUp' ? -1 : 1);
    const date = dayjs(value), columns = kind === 'day' ? 7 : kind === 'quarter' ? 2 : 3;
    const index = kind === 'day' ? (date.day() + 6) % 7 : kind === 'month' ? date.month() % columns : kind === 'year' ? (date.year() % 12 + 12) % 12 % columns : Math.floor(date.month() / 3) % columns;
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, Home: -index, End: columns - 1 - index }, delta = deltas[key];
    return delta === undefined ? undefined : date.add(delta * (kind === 'quarter' ? 3 : 1), kind === 'day' ? 'day' : kind === 'year' ? 'year' : 'month').valueOf();
}
export function datePanelValue(value: number, type: string, dataset: unknown) {
    if (type !== 'datetime') return datePanelUnit(value, datePanelKind(type));
    const date = dayjs(value), time = dayjs(datePanelReference(dataset));
    return date.hour(time.hour()).minute(time.minute()).second(time.second()).millisecond(0).valueOf();
}
