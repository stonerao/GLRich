import dayjs from 'dayjs';
import { analysisTimestamp, record, type ScreenComponent } from '@w3d/screen-core';

export interface TimelineNode { value: string; label: string }
export const timelineTime = (value: string) => analysisTimestamp(/^-?\d+$/.test(value) ? Number(value) : value);
export function timelineDataset(dataset: unknown) {
    const source = record(dataset);
    return Array.isArray(dataset) ? dataset : Array.isArray(source.source) ? source.source : Array.isArray(source.records) ? source.records : dataset;
}
export function projectTimelineDataset(component: ScreenComponent): ScreenComponent {
    const option = component.option, wrapped = Array.isArray(record(option.dataset).source);
    if (option.dataMode !== 'custom' && !wrapped) return component;
    const dataset = timelineDataset(option.dataset);
    if (dataset === option.dataset && (!wrapped || option.dataMode === 'custom')) return component;
    return { ...component, option: { ...option, dataset, ...(wrapped ? { dataMode: 'custom' } : {}) } };
}
export function timelineField(component: ScreenComponent, key: 'label' | 'value') {
    const encode = record(record(record(component.request).dataModelConfig).encodeMapping), fields = record(component.option.fieldMapping), mapped = Array.isArray(encode[key]) ? encode[key][0] : encode[key];
    return String(mapped || fields[key] || key);
}
export function timelineNodes(component: ScreenComponent): TimelineNode[] {
    const option = component.option;
    if (option.dataMode === 'custom') {
        const label = timelineField(component, 'label'), value = timelineField(component, 'value');
        const dataset = timelineDataset(option.dataset), rows = Array.isArray(dataset) ? dataset : [];
        return rows.filter((row): row is Record<string, unknown> => row !== null && typeof row === 'object').map(row => ({ value: String(row[value] ?? ''), label: String(row[label] ?? '') }));
    }
    const count = option.totalNodes === undefined ? 5 : Number(option.totalNodes), date = dayjs(String(option.pointDate || ''));
    if (!Number.isFinite(count) || count < 0) throw new Error('时间节点数必须是非负数');
    if (!date.isValid()) throw new Error('请配置有效的起点／终点日期');
    const unit = String(option.granularity || 'day'), stride = unit === 'quarter' ? 3 : 1;
    if (!['day', 'week', 'month', 'quarter', 'year'].includes(unit)) throw new Error('时间粒度不支持');
    return Array.from({ length: Math.ceil(count) }, (_, index) => { const offset = option.pointType === 'end' ? index - count + 1 : index, point = date.add(offset * stride, unit === 'quarter' ? 'month' : unit as dayjs.ManipulateType); return { value: point.format('YYYY-MM-DD'), label: point.format(String(option.dateFormat || 'YYYY/MM/DD')) }; });
}
export function advanceTimeline(index: number, length: number, step: number, loop: boolean, direction: 1 | -1) {
    if (!length) return { index: -1, stop: true };
    if (index < 0) return { index: direction === 1 ? 0 : length - 1, stop: false };
    const next = index + direction * Math.max(1, Math.floor(step));
    if (next >= 0 && next < length) return { index: next, stop: false };
    return loop ? { index: direction === 1 ? 0 : length - 1, stop: false } : { index, stop: direction === 1 };
}
