import { record, type DataRecord } from '@w3d/screen-core';
import { option as defaults } from '../../../components/Charts/Mores/KLine/defaults';

export const klineMAChoices = [5, 10, 20, 30, 60];
export const klinePeriodChoices = defaults.period.options;
export const klineSourceIntervals = [
    { value: 'unknown', label: '未声明' },
    { value: 'minute', label: '分钟或更细' },
    { value: 'hour', label: '小时线' },
    { value: 'day', label: '日线' },
    { value: 'week', label: '周线' },
    { value: 'month', label: '月线' },
    { value: 'year', label: '年线' }
];

const compatiblePeriods: Record<string, string[]> = {
    minute: ['minute', 'day', 'week', 'month', 'year'],
    hour: ['day', 'week', 'month', 'year'],
    day: ['day', 'week', 'month', 'year'],
    week: ['week'],
    month: ['month', 'year'],
    year: ['year']
};

export function klineSourceInterval(option: DataRecord) {
    const source = String(record(option.period).sourceInterval || 'unknown');
    return Object.hasOwn(compatiblePeriods, source) ? source : 'unknown';
}

export function klinePeriodAllowed(option: DataRecord, period: string) {
    const allowed = compatiblePeriods[klineSourceInterval(option)];
    return !allowed || !klinePeriodChoices.some(choice => choice.value === period) || allowed.includes(period);
}

export function klinePeriodOptions(option: DataRecord) {
    const configured = record(option.period).options;
    return (Array.isArray(configured) ? configured : defaults.period.options).map(record);
}

export function readKLineMA(option: DataRecord) {
    const ma = record(option.ma);
    return { ...defaults.ma, ...ma,
        periods: Array.isArray(ma.periods) ? ma.periods as number[] : defaults.ma.periods,
        colors: Array.isArray(ma.colors) ? ma.colors : defaults.ma.colors
    };
}

export function setKLineMAPeriods(option: DataRecord, periods: number[]) {
    option.ma = { ...record(option.ma), periods: [...(periods.length ? periods : [5])].sort((a, b) => a - b) };
}

export function klineZoomShown(option: DataRecord): boolean {
    return Array.isArray(option.dataZoom) ? option.dataZoom.some(item => record(item).show !== false) : record(option.dataZoom).show !== false;
}

export function setKLineZoom(option: DataRecord, show: boolean) {
    option.dataZoom = Array.isArray(option.dataZoom) && option.dataZoom.length ? option.dataZoom.map(item => {
        const zoom = record(item);
        // inside 缩放需要 disabled 才能停止鼠标缩放，窗口范围与其它配置保持。
        return { ...zoom, show, ...(zoom.type === 'inside' ? { disabled: !show } : {}) };
    }) : { ...record(option.dataZoom), show };
}
