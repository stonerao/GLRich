import { record, writePath, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { numberOf, scalarCell } from '../data';

export function waterPoloMaximum(component: ScreenComponent): number {
    const maximum = numberOf(component.option.maxValue);
    return maximum !== null && maximum > 0 ? maximum : 100;
}

export function waterPoloRatio(component: ScreenComponent): number | null {
    if (component.option.dataset === undefined) {
        const series = record(Array.isArray(component.option.series) ? component.option.series[0] : component.option.series);
        const value = Array.isArray(series.data) ? series.data[0] : undefined;
        return numberOf(value && typeof value === 'object' ? record(value).value : value);
    }
    const value = scalarCell(component).value;
    return value === null ? null : value > 1 ? value / 100 : value;
}

export function prepareWaterPoloCurrent(component: ScreenComponent, current: number) {
    const cell = scalarCell(component);
    if (!cell.path) throw Error('当前数据没有可定位的数值单元格，请先在静态数据中配置数值字段。');
    const ratio = current / waterPoloMaximum(component);
    const stored = ratio > 1 ? ratio * 100 : ratio;
    if (!Number.isFinite(stored)) throw Error('当前值超出可保存的数值范围。');
    const path = cell.path;
    return { requestDependent: cell.requestDependent, update: (option: DataRecord) => {
        writePath(option, path, stored);
        const series = record(Array.isArray(option.series) ? option.series[0] : option.series), data = Array.isArray(series.data) ? series.data : [], first = data[0];
        series.data = [first && typeof first === 'object' && !Array.isArray(first) ? { ...record(first), value: ratio } : ratio, ...data.slice(1)];
    } };
}
