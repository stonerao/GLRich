import { record, type DataRecord } from '@w3d/screen-core';

export function readAxisConfig(name: string, value: unknown): DataRecord {
    const axis = structuredClone(record(value)), horizontal = name === 'xAxis';
    const text = horizontal ? '#bcd3eb' : '#B9B8CE', line = horizontal ? '#5e6975' : '#B9B8CE', tick = horizontal ? '#333333' : '#B9B8CE';
    if (horizontal) { if (axis.show === undefined) axis.show = true; if (!axis.name) axis.name = ''; }
    if (!axis.nameTextStyle) axis.nameTextStyle = { color: text, fontSize: 12 };
    if (!axis.axisLine) axis.axisLine = { show: true, lineStyle: { color: line, width: 1 } };
    const axisLine = record(axis.axisLine);
    if (axisLine.show === undefined) axisLine.show = true;
    if (!axisLine.lineStyle) axisLine.lineStyle = { color: line, width: 1 };
    if (!axis.axisTick) axis.axisTick = { show: true, length: 5, lineStyle: { color: tick, width: 1 } };
    if (!record(axis.axisTick).lineStyle) record(axis.axisTick).lineStyle = { color: tick, width: 1 };
    if (!axis.axisLabel) axis.axisLabel = { show: true, color: text, fontSize: 12, rotate: 0, ...(horizontal ? { interval: 'auto' } : {}) };
    const label = record(axis.axisLabel);
    if (horizontal) {
        if (label.show === undefined) label.show = true;
        if (!label.color) label.color = text;
        if (!label.fontSize) label.fontSize = 12;
        if (label.interval === undefined || label.interval === null) label.interval = 'auto';
    }
    if (!label.__textWrap) label.__textWrap = { enabled: false, perLine: 6, englishMode: 'char', vertical: false, verticalColumnSize: 6, columnGap: 1 };
    const splitColor = horizontal ? 'rgba(255, 255, 255, 0.1)' : 'rgba(255,255,255,0.1)';
    if (!axis.splitLine) axis.splitLine = { show: !horizontal, lineStyle: { color: splitColor, width: 1, type: 'dashed' } };
    if (horizontal && record(axis.splitLine).show === undefined) record(axis.splitLine).show = false;
    if (!record(axis.splitLine).lineStyle) record(axis.splitLine).lineStyle = { color: splitColor, width: 1, type: 'dashed' };
    return axis;
}
export function axisRangeValue(value: unknown): unknown {
    const text = String(value ?? '').trim();
    if (text === 'dataMin' || text === 'dataMax') return text;
    const number = Number.parseFloat(text);
    return !text || text.toLowerCase() === 'auto' || Number.isNaN(number) ? null : number;
}
export function axisDisplay(name: string, value: unknown): DataRecord {
    const axis = { ...record(value) };
    if (name === 'xAxis') {
        const label = { ...record(axis.axisLabel) }, interval = Number(label.interval);
        label.interval = Number.isFinite(interval) && interval !== 0 ? interval : null;
        axis.axisLabel = label;
    } else for (const key of ['min', 'max', 'interval']) if (axis[key] === null || axis[key] === undefined || axis[key] === 'auto') axis[key] = '';
    return axis;
}
