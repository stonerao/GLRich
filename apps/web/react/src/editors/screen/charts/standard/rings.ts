import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { legendWithData } from '../../runtime/echarts/legend';
import { display, escapeHtml, list, namedValues } from './data';
import { readRingGroupConfig, ringGroupPalette } from './ring-group/model';
import { readWaterPoloStyle } from './water-polo/model';
import { waterPoloMaximum, waterPoloRatio } from './water-polo/value';
import { defaultPieCircleSeries, pieCircleDefaultProgressStyle, pieCircleDefaultTrackStyle, pieCircleMeasure, readPieCircleCenter, readPieCircleShape } from './pie-circle/model';

export function ringGroup(component: ScreenComponent, option: DataRecord): DataRecord {
    const config = readRingGroupConfig(option), rows = namedValues(component), colors = ringGroupPalette(option);
    const total = rows.reduce((sum, row) => sum + Math.max(0, row.value ?? 0), 0), decimals = Math.max(0, Math.min(20, Number(config.percentDecimals ?? 1)));
    const outer = Math.max(1, Number(config.outerRadius ?? 80)), inner = Math.max(0, Math.min(outer, Number(config.innerRadius ?? 60))), fit = rows.length > 1 ? Math.min(1, component.attr.w * .8 * .9 / (rows.length * Math.min(component.attr.w, component.attr.h) * outer / 100)) : 1;
    const series = rows.map((row, index) => {
        const percent = row.value === null || row.value < 0 || total <= 0 ? null : row.value / total * 100, color = colors[index % colors.length];
        const parts = [config.showName !== false ? `{name|${display(row.name)}}` : '', config.showValue !== false ? `{value|${display(row.value)}}` : '', config.showPercent !== false ? `{percent|${percent === null ? '—' : percent.toFixed(decimals) + '%'}}` : ''].filter(Boolean);
        return { type: 'pie', name: display(row.name), radius: [String(inner * fit) + '%', String(outer * fit) + '%'], center: [(rows.length === 1 ? Number(config.centerX ?? 50) : 10 + 80 / rows.length * (index + .5)) + '%', String(config.centerY ?? 45) + '%'], startAngle: config.startAngle ?? 90, clockwise: config.clockwise !== false,
            avoidLabelOverlap: false, labelLine: { show: false }, label: { show: config.showLabel !== false, position: 'center', formatter: parts.join('\n') || ' ', rich: {
                name: { fontSize: config.labelFontSize ?? 14, color: config.labelColor || '#fff', fontStyle: 'italic', padding: [0, 0, 3, 0] },
                value: { fontSize: config.valueFontSize ?? 18, color: config.valueColor || '#fff', fontWeight: 'bold', fontStyle: 'normal', padding: [0, 0, 3, 0] },
                percent: { fontSize: Number(config.valueFontSize ?? 18) - 2, color: config.percentColor || color, fontWeight: 'bold' } } },
            itemStyle: { borderRadius: 4 }, emphasis: { scale: true, scaleSize: 5 },
            data: [{ value: percent ?? 0, name: display(row.name), rawName: row.name, rawValue: row.rawValue, originalIndex: row.dataIndex, row: row.row, itemStyle: { color }, label: { show: config.showLabel !== false } },
                { value: percent === null ? 100 : Math.max(0, 100 - percent), name: '', itemStyle: { color: config.showBackground === false ? 'transparent' : config.backgroundColor || 'rgba(200,200,200,0.3)' }, emphasis: { disabled: true }, tooltip: { show: false }, label: { show: false }, silent: true }] };
    });
    return { ...option, dataset: undefined, series, __missingValue: !rows.some(row => row.value !== null && row.value >= 0), legend: legendWithData(option.legend, rows.map((row, index) => ({ name: display(row.name), itemStyle: { color: colors[index % colors.length] } })), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series }), tooltip: { ...record(option.tooltip), formatter: (input: unknown) => { const point = record(input), row = rows[Number(point.seriesIndex)]; return row ? escapeHtml(row.name) + ': ' + escapeHtml(row.value) + (row.value === null || total <= 0 ? '' : ' (' + (Math.max(0, row.value) / total * 100).toFixed(decimals) + '%)') : ''; } } };
}

export function pieCircle(component: ScreenComponent, option: DataRecord): DataRecord {
    const { value, text } = pieCircleMeasure(component), shape = readPieCircleShape(option), center = readPieCircleCenter(option);
    const template = list(option.series)[0] || defaultPieCircleSeries(shape.startAngle), styles = list(template.data);
    const progressStyle = styles[0]?.itemStyle || { ...pieCircleDefaultProgressStyle }, trackStyle = styles[1]?.itemStyle || { ...pieCircleDefaultTrackStyle }, angle = Math.max(1, Math.min(360, Number(shape.angleRange ?? 360))), ratio = angle / 360;
    const count = Math.max(1, Math.min(1000, Math.floor(Number(shape.segmentCount ?? 40)))), segmented = shape.style === 'segmented', filled = value === null ? 0 : Math.min(count, value > 0 ? Math.max(1, Math.floor(value / 100 * count)) : 0);
    const data: DataRecord[] = segmented ? Array.from({ length: count }, (_, index) => ({ value: ratio * 100 / count, name: index < filled ? '进度' : '轨道', itemStyle: index < filled ? progressStyle : trackStyle })) : [{ value: (value ?? 0) * ratio, name: '进度', itemStyle: progressStyle }, { value: (100 - (value ?? 0)) * ratio, name: '轨道', itemStyle: trackStyle }];
    if (angle < 360) data.push({ value: 100 * (1 - ratio), name: '占位', itemStyle: { color: 'transparent', opacity: 0, borderWidth: 0 }, emphasis: { disabled: true }, tooltip: { show: false } });
    const { hoverAnimation, ...pieTemplate } = template;
    return { ...option, dataset: undefined, series: [{ ...pieTemplate, emphasis: { ...record(template.emphasis), scale: hoverAnimation ?? record(template.emphasis).scale ?? true }, type: 'pie', encode: undefined, barWidth: undefined, startAngle: shape.startAngle ?? 90, padAngle: segmented ? shape.segmentGap ?? 2 : 0, label: { show: false }, data }],
        graphic: center.show === false ? [] : [{ type: 'text', left: center.left ?? 'center', top: center.top ?? 'middle', silent: true, z: 100, style: { ...record(center.textStyle), text, fill: record(center.textStyle).color ?? '#56B9F8', fontSize: record(center.textStyle).fontSize ?? 30, align: 'center', verticalAlign: 'middle' } }],
        tooltip: { ...record(option.tooltip), formatter: () => text }, __missingValue: value === null };
}

export function waterPolo(component: ScreenComponent, option: DataRecord): DataRecord {
    const value = waterPoloRatio(component), template = readWaterPoloStyle(list(option.series)[0]), label = record(template.label), wave = record(option.waveGradient), inner = record(option.innerGradient);
    const gradient = (config: DataRecord, fallback: unknown) => config.enabled ? { type: 'linear', angle: config.angle ?? 180, colorStops: [{ offset: 0, color: config.startColor || '#446bf5' }, { offset: 1, color: config.endColor || '#2ca3e2' }] } : config.startColor || fallback;
    const count = Math.max(1, Math.min(20, Math.floor(Number(template.waveCount ?? 1))));
    return { ...option, dataset: undefined, series: [{ ...template, type: 'liquidFill', data: value === null ? [] : Array.from({ length: count }, () => value),
        color: [gradient(wave, Array.isArray(template.color) ? template.color[0] : '#446bf5')],
        backgroundStyle: { ...record(template.backgroundStyle), color: inner.enabled ? gradient(inner, record(template.backgroundStyle).color) : record(template.backgroundStyle).color ?? inner.startColor },
        itemStyle: { ...record(template.itemStyle), shadowColor: option.overlapColor ?? record(template.itemStyle).shadowColor },
        direction: option.shakeAnimation === false ? 'none' : template.direction || 'right', animationDuration: option.valueAnimation === false ? 0 : template.animationDuration ?? 1000,
        animationDurationUpdate: option.valueAnimation === false ? 0 : template.animationDurationUpdate ?? template.animationDuration ?? 1000,
        label: { ...label, formatter: () => value === null ? '—' : option.displayType === 'value' ? String(Number((value * waterPoloMaximum(component)).toFixed(2))) : (value * 100).toFixed(2) + '%' } }], __missingValue: value === null };
}
