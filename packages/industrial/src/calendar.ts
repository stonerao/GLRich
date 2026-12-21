export interface BusinessCalendarContext {
    today: string;
    timeZone?: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
const dayMs = 86_400_000;

export function addBusinessDays(date: string, amount: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) + amount * dayMs).toISOString().slice(0, 10);
}

export function businessDayDifference(date: string, baseline: string): number {
    return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${baseline}T00:00:00Z`)) / dayMs;
}

function partsAt(epochMs: number, timeZone: string): Record<string, string> {
    let formatter = formatters.get(timeZone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-GB', {
            timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        });
        formatters.set(timeZone, formatter);
    }
    return Object.fromEntries(formatter.formatToParts(epochMs).map(part => [part.type, part.value]));
}

function offsetAt(epochMs: number, timeZone: string): number {
    const parts = partsAt(epochMs, timeZone);
    return (Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
        - Math.floor(epochMs / 1000) * 1000) / 60_000;
}

export function businessTimestampMs(value: string, timeZone = 'Asia/Shanghai'): number {
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return Date.parse(value);
    const local = value.length === 10 ? `${value}T00:00:00` : value.replace(' ', 'T');
    const nominal = Date.parse(`${local}Z`);
    // 无时区的原本机记录按业务时区解释，不使用服务器操作系统时区。
    let result = nominal - offsetAt(nominal, timeZone) * 60_000;
    result = nominal - offsetAt(result, timeZone) * 60_000;
    return result;
}

export function formatBusinessTimestamp(value: string, timeZone = 'Asia/Shanghai'): string {
    const epochMs = businessTimestampMs(value, timeZone);
    const parts = partsAt(epochMs, timeZone);
    const offset = offsetAt(epochMs, timeZone);
    const magnitude = Math.abs(offset);
    const suffix = `${offset >= 0 ? '+' : '-'}${String(Math.floor(magnitude / 60)).padStart(2, '0')}:${String(magnitude % 60).padStart(2, '0')}`;
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${suffix}`;
}

export function businessDateAt(epochMs: number, timeZone = 'Asia/Shanghai'): string {
    const parts = partsAt(epochMs, timeZone);
    return `${parts.year}-${parts.month}-${parts.day}`;
}
