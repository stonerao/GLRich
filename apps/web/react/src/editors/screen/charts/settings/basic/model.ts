import { record, type DataRecord } from '@w3d/screen-core';
import { defaultColorScheme } from '../ColorScheme';

export const basicConfigKeys = new Set(['BubbleCommon', 'LineGradientSingle', 'WaterPolo', 'RingGroup', 'LineCommon', 'TreeMap', 'PieCommon', 'Heatmap', 'DynamicWordCloud', 'TriangleBar', 'PieCircle', 'Funnel', 'Sankey', 'BarStacked', 'KLine', 'Radar', 'BarCommon', 'BarCrossrange', 'BarLine', 'BarComparative']);
export const basicTopNKeys = new Set(['BubbleCommon', 'LineGradientSingle', 'LineCommon', 'TriangleBar', 'BarStacked', 'BarCommon', 'BarCrossrange', 'BarLine', 'BarComparative']);
export const basicEasing: Record<string, string> = { none: '', bounce: 'bounceOut', elastic: 'elasticOut', back: 'backOut', expo: 'exponentialOut', cubic: 'cubicOut', linear: 'linear' };
const first = (value: unknown) => record(Array.isArray(value) ? value[0] : value);
const roots = (value: unknown) => (Array.isArray(value) ? value : value ? [value] : []).map(record);

export function readBasicConfig(option: DataRecord, auxiliaryFallback?: unknown[]): DataRecord {
    const config = structuredClone(record(option.mixed25D)), title = first(option.title), tooltip = first(option.tooltip);
    if (!config.colors) config.colors = { ...structuredClone(defaultColorScheme), selected: '#1890ff' };
    const auxiliary = record(record(option.mixed25D).colors).auxiliary;
    if (auxiliaryFallback && !(Array.isArray(auxiliary) && auxiliary.length)) record(config.colors).auxiliary = structuredClone(auxiliaryFallback);
    if (!config.title) config.title = { show: false, text: title.text !== undefined && String(title.text).trim() ? String(title.text) : '图表标题', position: 'left', color: '#bcd3eb', fontSize: 24, fontWeight: 'normal', left: 30, right: 30, top: 15 };
    const heading = record(config.title);
    if (heading.text === '图表标题' && title.text !== undefined && String(title.text).trim()) heading.text = String(title.text).trim();
    if (heading.right === undefined) heading.right = 30;
    for (const [key, value] of Object.entries({ barStyle: 'cube', topN: 'none', topNValue: 5, barWidthType: 'auto', categoryGap: 30, barGap: '30%', animation: 'cubic', animationDuration: 15 })) if (config[key] === undefined) config[key] = value;
    if (!config.line) config.line = { smooth: false };
    if (!config.tooltip) config.tooltip = { show: true, type: 'all', trigger: 'hover', backgroundColor: 'rgba(0, 0, 0, 0.85)', borderWidth: 1, borderColor: '#000000', padding: 5, textColor: '#ffffff', fontSize: 12, unit: tooltip.unit ?? '' };
    const tip = record(config.tooltip);
    if (tip.unit === undefined) tip.unit = '';
    if (option.tooltip) {
        for (const key of ['show', 'borderWidth', 'padding']) if (tooltip[key] !== undefined) tip[key] = tooltip[key];
        for (const key of ['backgroundColor', 'borderColor']) if (tooltip[key]) tip[key] = tooltip[key];
        if (tooltip.trigger === 'item') tip.type = 'single';
        else if (tooltip.trigger === 'axis') tip.type = 'all';
        tip.trigger = tooltip.triggerOn === 'click' ? 'click' : 'hover';
        if (record(tooltip.textStyle).color) tip.textColor = record(tooltip.textStyle).color;
        if (record(tooltip.textStyle).fontSize) tip.fontSize = record(tooltip.textStyle).fontSize;
    }
    if (option.animation !== undefined) {
        if (!option.animation) config.animation = 'none';
        else if (option.animationEasing) config.animation = Object.keys(basicEasing).find(key => basicEasing[key] === option.animationEasing) || config.animation;
    }
    if (option.animationDuration !== undefined && Number(option.animationDuration) !== Number(config.animationDuration || 15) * 100) config.animationDuration = Math.round(Number(option.animationDuration) / 100);
    if (option.title) {
        for (const key of ['show', 'text', 'top']) if (title[key] !== undefined) heading[key] = title[key];
        for (const [key, target] of [['color', 'color'], ['fontSize', 'fontSize'], ['fontWeight', 'fontWeight']]) if (record(title.textStyle)[key]) heading[target] = record(title.textStyle)[key];
        if (title.left === 'center') heading.position = 'center';
        else if (title.left === 'right' || title.right !== undefined) { heading.position = 'right'; if (title.right !== undefined) heading.right = title.right; }
        else { heading.position = 'left'; if (title.left !== undefined) heading.left = title.left; }
    }
    return config;
}

function normalizePosition(value: unknown): unknown {
    if (value === null || value === undefined) return 'auto';
    if (typeof value === 'number') return Number.isFinite(value) ? value : 'auto';
    const text = String(value).trim();
    return text === '' ? 'auto' : /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text;
}

export function syncBasicTitle(option: DataRecord) {
    const title = record(record(option.mixed25D).title), current = first(option.title);
    const next = { ...current, show: title.show, text: title.text, left: title.position === 'center' ? 'center' : title.position === 'right' ? undefined : normalizePosition(title.left), right: title.position === 'right' ? normalizePosition(title.right) : undefined, top: normalizePosition(title.top), textStyle: { ...record(current.textStyle), color: title.color, fontSize: title.fontSize, fontWeight: title.fontWeight } };
    option.title = Array.isArray(option.title) ? [next, ...option.title.slice(1)] : next;
}

export function syncBasicTooltip(option: DataRecord) {
    const config = record(option.mixed25D), tip = record(config.tooltip), current = first(option.tooltip);
    const next = { ...current, show: tip.show, trigger: tip.type === 'single' ? 'item' : 'axis', triggerOn: tip.trigger === 'click' ? 'click' : 'mousemove', axisPointer: { ...record(current.axisPointer), type: tip.trigger === 'click' ? 'none' : 'line' }, backgroundColor: tip.backgroundColor, borderWidth: tip.borderWidth, borderColor: tip.borderColor, padding: tip.padding, textStyle: { ...record(current.textStyle), color: tip.textColor, fontSize: tip.fontSize }, unit: tip.unit || '' };
    option.tooltip = Array.isArray(option.tooltip) ? [next, ...option.tooltip.slice(1)] : next;
    config.tooltipUnit = tip.unit || '';
}

export function syncBasicAnimation(option: DataRecord) {
    const config = record(option.mixed25D), enabled = config.animation !== 'none', duration = Number(config.animationDuration || 15) * 100;
    const easing = basicEasing[String(config.animation)] || 'cubicOut';
    option.animation = enabled;
    option.animationDuration = duration;
    if (enabled && config.animation) option.animationEasing = easing;
    for (const series of roots(option.series)) { series.animation = enabled; series.animationDuration = duration; if (enabled && config.animation) series.animationEasing = easing; }
}

export function syncBasicSmooth(option: DataRecord) {
    for (const series of roots(option.series)) if (series.type === 'line') series.smooth = record(record(option.mixed25D).line).smooth || false;
}

function projectColor(value: unknown, angled: boolean): unknown {
    const color = record(value);
    if (color.type !== 'linear' || !color.colorStops) return value;
    const angle = (Number(color.angle ?? 90) - 90) * Math.PI / 180;
    const coordinates = angled ? { x: .5 - Math.cos(angle) * .5, y: .5 - Math.sin(angle) * .5, x2: .5 + Math.cos(angle) * .5, y2: .5 + Math.sin(angle) * .5 } : { x: 0, y: 0, x2: 0, y2: 1 };
    return { type: 'linear', ...coordinates, colorStops: structuredClone(color.colorStops) };
}

export function syncBasicPalette(option: DataRecord, preserveCustomLineColors = false) {
    const colors = record(record(option.mixed25D).colors).auxiliary;
    if (!Array.isArray(colors) || !colors.length) return;
    option.color = colors.map(value => projectColor(value, false));
    for (const [index, series] of roots(option.series).entries()) {
        if (series.type === 'pie' || preserveCustomLineColors && series.customLineColor === true) continue;
        const color = colors[index % colors.length];
        series.itemStyle = { ...record(series.itemStyle), color: projectColor(color, true) };
        if (series.type === 'line') series.lineStyle = { ...record(series.lineStyle), color: typeof color === 'string' ? color : record((Array.isArray(record(color).colorStops) ? record(color).colorStops as unknown[] : [])[0]).color || '#1890ff' };
    }
}

export function syncBasicColors(option: DataRecord, previous: DataRecord = {}) {
    const colors = record(record(option.mixed25D).colors), textDefaults = ['#bcd3eb', '#b9b8ce', '#ffffff', '#fff'], lineDefaults = ['#5e6975', '#b9b8ce', '#333333'];
    const isDefault = (value: unknown, defaults: string[], prior: unknown) => !value || typeof value === 'string' && defaults.includes(value.toLowerCase()) || prior !== undefined && value === prior;
    for (const axis of [...roots(option.xAxis), ...roots(option.yAxis)]) {
        axis.axisLabel = { ...record(axis.axisLabel) }; axis.nameTextStyle = { ...record(axis.nameTextStyle) };
        for (const style of [record(axis.axisLabel), record(axis.nameTextStyle)]) if (isDefault(style.color, textDefaults, previous.text)) style.color = colors.text;
        axis.axisLine = { ...(axis.axisLine ? record(axis.axisLine) : { show: true }), lineStyle: { ...record(record(axis.axisLine).lineStyle) } };
        const line = record(record(axis.axisLine).lineStyle);
        if (isDefault(line.color, lineDefaults, previous.line)) line.color = colors.line;
    }
    for (const legend of roots(option.legend)) { legend.textStyle = { ...record(legend.textStyle) }; if (isDefault(record(legend.textStyle).color, textDefaults, previous.text)) record(legend.textStyle).color = colors.text; }
}

export function readTopNMode(config: DataRecord): string {
    const count = config.topN;
    if (['none', 'top3', 'top5', 'top10', 'custom'].includes(String(count))) return String(count);
    return Number(count) === 0 ? 'none' : [3, 5, 10].includes(Number(count)) ? 'top' + count : 'custom';
}

export function setBasicTopN(option: DataRecord, mode: string, custom: number | null) {
    const config = record(option.mixed25D);
    config.topNValue = custom;
    config.topN = mode === 'custom' ? custom || 5 : Number({ none: 0, top3: 3, top5: 5, top10: 10 }[mode as 'none' | 'top3' | 'top5' | 'top10'] || 0);
}
