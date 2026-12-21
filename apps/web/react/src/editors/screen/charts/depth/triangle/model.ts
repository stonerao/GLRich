import { record, type DataRecord } from '@w3d/screen-core';

export const triangleLabel = { show: true, position: 'top', color: '#fff', fontSize: 12 };
export function readTriangleSeries(value: unknown): DataRecord {
    const series = record(value);
    return { ...series, itemStyle: series.itemStyle || { color: null }, label: series.label || { ...triangleLabel } };
}
export function triangleSeriesList(option: DataRecord): DataRecord[] {
    return (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map(record);
}
export function readTriangleBar(option: DataRecord) {
    const first = triangleSeriesList(option).find(item => item.type === 'pictorialBar' || !item.type);
    return { barWidth: first?.barWidth ?? 20, barGap: first?.barGap ?? '30%' };
}
export function setTriangleBar(option: DataRecord, field: 'barWidth' | 'barGap', value: unknown) {
    const next = field === 'barWidth' ? value ?? 20 : value || '30%';
    for (const series of triangleSeriesList(option)) series[field] = next;
}
export function readTriangleThreshold(option: DataRecord): DataRecord {
    return option.triangleMarkLine ? record(option.triangleMarkLine) : { show: true, lines: [{ value: 3.5, color: '#ff4d4f' }] };
}
export const createTriangleLine = () => ({ value: 4, color: '#ff4d4f', type: 'solid' });

export function triangleExtensions(option: DataRecord) {
    const series = triangleSeriesList(option).map(item => {
        const extra = { ...item };
        delete extra.barWidth;
        delete extra.barGap;
        const groups: [string, string[]][] = [['itemStyle', ['color']], ['label', Object.keys(triangleLabel)]];
        for (const [key, fields] of groups) {
            if (!item[key]) continue;
            const group = Object.fromEntries(Object.entries(record(item[key])).filter(([field]) => !fields.includes(field)));
            if (Object.keys(group).length) extra[key] = group;
            else delete extra[key];
        }
        return extra;
    });
    const threshold = { ...record(option.triangleMarkLine) };
    delete threshold.show;
    if (Array.isArray(threshold.lines)) {
        const lines = threshold.lines.map(line => Object.fromEntries(Object.entries(record(line)).filter(([field]) => !['value', 'color', 'type'].includes(field))));
        if (lines.some(line => Object.keys(line).length)) threshold.lines = lines;
        else delete threshold.lines;
    }
    return { series, threshold };
}
