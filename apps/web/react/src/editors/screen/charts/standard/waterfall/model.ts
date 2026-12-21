import { record, type DataRecord } from '@w3d/screen-core';
import { defaultColorScheme } from '../../settings/ColorScheme';

export const waterfallColors = { ...defaultColorScheme, selected: '#1890ff', positive: '#36d399', negative: '#ff6b6b', total: '#1890ff' };
export function readWaterfallConfig(option: DataRecord): DataRecord {
    const stored = option.waterfall;
    const config: DataRecord = stored ? { ...record(stored) } : { useCustomColors: false, showTotal: true, totalLabel: '总计', totalPosition: 'end' };
    return { ...config, colors: config.colors || structuredClone(waterfallColors) };
}
export function readWaterfallColors(option: DataRecord) {
    const colors = { ...record(record(option.waterfall).colors) };
    for (const key of ['selected', 'text', 'line'] as const) if (colors[key] === undefined) colors[key] = waterfallColors[key];
    if (!Array.isArray(colors.auxiliary) || !colors.auxiliary.length) colors.auxiliary = [...waterfallColors.auxiliary];
    return colors;
}
export function createWaterfallSeries(): DataRecord {
    return { name: '变化值', type: 'bar', stack: 'waterfall', label: { show: true, position: 'top', color: '#fff', fontSize: 12 }, itemStyle: { color: null, borderRadius: 0 } };
}
const seriesList = (option: DataRecord): DataRecord[] => (Array.isArray(option.series) ? option.series : option.series ? [option.series] : []).map(record);
export function readWaterfallControls(option: DataRecord): DataRecord {
    const config = readWaterfallConfig(option), colors = record(config.colors);
    const series = seriesList(option).find(item => item.name === '变化值') || createWaterfallSeries(), label = record(series.label);
    return {
        barWidth: series.barWidth || 15, barGap: series.barGap || '30%',
        useCustomColors: config.useCustomColors === true, positiveColor: colors.positive || '#36d399', negativeColor: colors.negative || '#ff6b6b', totalColor: colors.total || '#1890ff',
        labelShow: label.show !== false, labelFontSize: label.fontSize || 12, labelColor: label.color || '#fff', labelPosition: label.position || 'top',
        showTotal: config.showTotal !== false, totalLabel: config.totalLabel || '总计', totalPosition: config.totalPosition || 'end'
    };
}
export function setWaterfallControl(option: DataRecord, field: string, value: unknown) {
    const labels: Record<string, string> = { labelShow: 'show', labelFontSize: 'fontSize', labelColor: 'color', labelPosition: 'position' };
    if (field === 'barWidth' || field === 'barGap' || labels[field]) {
        const series = seriesList(option);
        let change = series.find(item => item.name === '变化值');
        if (!change) {
            change = createWaterfallSeries();
            option.series = [...series, change];
        }
        if (labels[field]) {
            if (!change.label) change.label = {};
            record(change.label)[labels[field]] = field === 'labelFontSize' ? value ?? 12 : value;
            return;
        }
        const next = field === 'barWidth' ? value ?? 15 : value || '30%';
        for (const item of seriesList(option)) if (item.type === 'bar') item[field] = next;
        return;
    }
    const config = readWaterfallConfig(option);
    const colors: Record<string, string> = { positiveColor: 'positive', negativeColor: 'negative', totalColor: 'total' };
    if (colors[field]) config.colors = { ...record(config.colors), [colors[field]]: value };
    else config[field] = field === 'totalLabel' ? value || '总计' : field === 'totalPosition' ? value || 'end' : value;
    option.waterfall = config;
}
