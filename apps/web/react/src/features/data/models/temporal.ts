type TemporalKind = 'DATE' | 'DATETIME';
const localPattern = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2})(\.\d{1,3})?)?)?$/;
const zonePattern = /T.*(?:Z|[+-]\d{2}:?\d{2})$/i;
const pad = (value: number, digits = 2) => String(value).padStart(digits, '0');

export function temporalInput(value: unknown, kind: TemporalKind): string {
    if (typeof value === 'string') {
        const local = value.match(localPattern);
        if (local) return kind === 'DATE' ? local[1] : local[1] + 'T' + (local[2] || '00:00') + ':' + (local[3] || '00') + (local[4] || '');
        if (!zonePattern.test(value)) return '';
    } else if (typeof value !== 'number') return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const day = pad(date.getFullYear(), 4) + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    return kind === 'DATE' ? day : day + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) + (date.getMilliseconds() ? '.' + pad(date.getMilliseconds(), 3) : '');
}

export function temporalParameter(input: string, previous: unknown, type: string): string | number | null {
    if (!input) return null;
    // 旧 Naive DatePicker 保存本地日期的毫秒时间戳，不能因更换控件改成日期字符串。
    if (typeof previous === 'number' || ((previous === null || previous === undefined || previous === '') && type === 'date')) return new Date(input.includes('T') ? input : input + 'T00:00:00').getTime();
    if (typeof previous === 'string' && zonePattern.test(previous)) return new Date(input.includes('T') ? input : input + 'T00:00:00').toISOString();
    return input;
}

