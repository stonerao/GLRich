import { record, type DataRecord } from '@w3d/screen-core';
import { cloneRuntime } from '../../../runtime/scripts/clone';
import { readWaterfallColors } from './model';

const textDefaults = ['#bcd3eb', '#b9b8ce', '#ffffff', '#fff', 'rgba(255, 255, 255, 0.6)', 'rgba(255, 255, 255, 0.5)'];
const lineDefaults = ['#666666', '#5e6975', '#b9b8ce', '#333333', 'rgba(255, 255, 255, 0.3)', 'rgba(255, 255, 255, 0.1)'];
const values = (input: unknown) => (Array.isArray(input) ? input : input ? [input] : []).map(record);
const inherited = (value: unknown, defaults: string[], fallback: unknown) => !value || typeof value === 'string' && defaults.includes(value.toLowerCase().trim()) ? fallback : value;

export function paintWaterfall(option: DataRecord): DataRecord {
    const result = cloneRuntime(option), colors = readWaterfallColors(option), text = colors.text || '#bcd3eb', line = colors.line || '#666666';
    const applyText = (target: DataRecord, key: string) => {
        const style = record(target[key]);
        target[key] = { ...style, color: inherited(style.color, textDefaults, text) };
    };
    for (const axis of [...values(result.xAxis), ...values(result.yAxis)]) {
        applyText(axis, 'axisLabel'); applyText(axis, 'nameTextStyle');
        if (!axis.axisLine) axis.axisLine = { show: true };
        for (const key of ['axisLine', 'splitLine', 'axisTick']) if (axis[key]) {
            const target = record(axis[key]), style = record(target.lineStyle);
            target.lineStyle = { ...style, color: inherited(style.color, lineDefaults, line) };
        }
    }
    for (const key of ['legend', 'visualMap', 'title', 'tooltip']) for (const target of values(result[key])) applyText(target, 'textStyle');
    const series = values(result.series), change = series.find(item => item.name === '变化值') || series[1];
    if (change) applyText(change, 'label');
    return result;
}
