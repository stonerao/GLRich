import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { scalarValue } from '../data';

export const pieCircleDefaultProgressStyle = { color: '#03a9f4', shadowBlur: 10, shadowColor: '#97e2f5' };
export const pieCircleDefaultTrackStyle = { color: '#00bcd44a', shadowBlur: 0, shadowColor: '#00bcd44a' };

export function defaultPieCircleSeries(startAngle: unknown): DataRecord {
    return { type: 'pie', radius: ['75%', '80%'], center: ['50%', '50%'], startAngle: startAngle ?? 90, hoverAnimation: true, label: { show: false }, data: [] };
}

export function readPieCircleShape(option: DataRecord): DataRecord {
    if (!option.circleShape) return { startAngle: 90, angleRange: 360, style: 'solid', segmentCount: 40, segmentGap: 2 };
    const shape = { ...record(option.circleShape) };
    for (const [key, value] of Object.entries({ style: 'solid', segmentCount: 40, segmentGap: 2 })) if (shape[key] === undefined) shape[key] = value;
    return shape;
}
export function readPieCircleCenter(option: DataRecord): DataRecord {
    const title = record(option.title), titleStyle = record(title.textStyle);
    if (!option.centerLabel) return {
        show: true, left: title.left ?? 'center', top: title.top ?? 'middle',
        textStyle: { color: titleStyle.color ?? '#56B9F8', fontSize: titleStyle.fontSize ?? 30, fontWeight: titleStyle.fontWeight ?? 'normal' }
    };
    const center = { ...record(option.centerLabel) };
    if (center.show === undefined) center.show = true;
    if (!center.textStyle) center.textStyle = { color: '#56B9F8', fontSize: 30, fontWeight: 'normal' };
    return center;
}
export function pieCircleMeasure(component: ScreenComponent) {
    const scalar = scalarValue(component), value = scalar === null ? null : Math.max(0, Math.min(100, scalar));
    const text = value === null ? '—' : value.toFixed(Math.max(0, Math.min(20, Number(component.option.precision ?? 2)))) + '%';
    return { value, text };
}
export function applyPieCirclePreset(option: DataRecord, angle: number) {
    const shape = readPieCircleShape(option), first = Array.isArray(option.series) ? option.series[0] : undefined;
    const startAngle = angle === 180 ? 180 : angle === 270 ? 225 : 90;
    const centerY = angle === 180 ? '70%' : angle === 270 ? '55%' : '50%';
    option.circleShape = { ...shape, angleRange: angle, startAngle };
    if (first) record(first).center = ['50%', centerY];
    if (option.title) {
        record(option.title).left = '50%';
        record(option.title).top = angle === 180 ? '75%' : centerY;
    }
}
export function syncPieCircleStart(option: DataRecord, angle: unknown) {
    if (angle === null) return;
    const first = Array.isArray(option.series) ? option.series[0] : undefined;
    if (first) record(first).startAngle = angle;
}
