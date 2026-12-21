export interface KLineTime {
    timestamp: number;
    day: string;
    minute: string;
    offset: string;
    dateOnly: boolean;
}

export function validKLineTimeZone(timeZone: string) {
    try { new Intl.DateTimeFormat('en', { timeZone }); return true; }
    catch { return false; }
}

export function createKLineCalendar(timeZone: string) {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset'
    });
    const parse = (value: unknown): KLineTime | null => {
        if (typeof value === 'string') {
            const input = value.trim(), date = input.slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(input)) return null;
            const dayTime = Date.parse(date + 'T00:00:00Z');
            if (!Number.isFinite(dayTime) || new Date(dayTime).toISOString().slice(0, 10) !== date) return null;
            if (input.length === 10) return { timestamp: dayTime, day: date, minute: '00:00', offset: '', dateOnly: true };
            value = Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(input) ? input : input + 'Z');
        }
        if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isFinite(new Date(value).getTime())) return null;
        const parts = formatter.formatToParts(value), pick = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value || '';
        return { timestamp: value, day: `${pick('year')}-${pick('month')}-${pick('day')}`, minute: `${pick('hour')}:${pick('minute')}`, offset: pick('timeZoneName'), dateOnly: false };
    };
    const bucket = (time: KLineTime, period: string) => {
        if (period === 'minute') {
            const minute = time.day + 'T' + time.minute;
            if (timeZone === 'UTC') return { key: minute, label: minute };
            const suffix = time.dateOnly ? '日期' : time.offset;
            return { key: minute + '|' + suffix, label: minute + ' ' + suffix };
        }
        const date = new Date(time.day + 'T00:00:00Z');
        if (period === 'week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
        else if (period === 'month') date.setUTCDate(1);
        else if (period === 'year') date.setUTCMonth(0, 1);
        const day = date.toISOString().slice(0, 10);
        return { key: day, label: day };
    };
    return { parse, bucket };
}
