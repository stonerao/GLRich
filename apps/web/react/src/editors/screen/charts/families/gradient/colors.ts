import { color as chartColor } from 'echarts/core';
import { record, type DataRecord } from '@w3d/screen-core';
import { primaryColor } from '../../themes/model';
import { defaultGradientPalette } from '../defaults';

export function gradientSeriesPalette(option: DataRecord, palette: unknown[] = []) {
    const mixed = record(record(option.mixed25D).colors).auxiliary, own = record(record(option.lineGradientSingle).colors).auxiliary;
    if (Array.isArray(mixed) && mixed.length) return mixed;
    if (Array.isArray(own) && own.length) return own;
    const color = chartColor.parse(primaryColor(palette[0], '#4992ff'));
    const first = color ? 'rgba(' + color.slice(0, 3).join(',') + ',' + color[3] * .5 + ')' : defaultGradientPalette[0];
    return [first, ...defaultGradientPalette.slice(1)];
}

export function gradientSeriesLineColor(item: DataRecord, index: number, colors: unknown[]) {
    const chosen = colors[index % colors.length] || '#1890ff';
    if (item.customLineColor) return record(item.lineStyle).color || chosen;
    const color = primaryColor(chosen, '#1890ff'), rgba = chartColor.parse(color);
    return rgba ? 'rgba(' + rgba.slice(0, 3).map(channel => Math.min(255, Math.round(channel * 1.15))).join(',') + ',' + rgba[3] + ')' : color;
}

export function setAutomaticGradientColor(item: DataRecord, index: number, option: DataRecord, palette: unknown[] = []) {
    item.customLineColor = false;
    const color = gradientSeriesLineColor(item, index, gradientSeriesPalette(option, palette));
    item.lineStyle = { ...record(item.lineStyle), color };
    item.itemStyle = { ...record(item.itemStyle), color };
}

export function setCustomGradientColor(item: DataRecord, color: unknown) {
    item.customLineColor = true;
    item.lineStyle = { ...record(item.lineStyle), color };
    item.itemStyle = { ...record(item.itemStyle), color };
}
