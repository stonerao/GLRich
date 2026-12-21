import { record, type DataRecord } from '@w3d/screen-core';

export interface TextSize { width: number; height: number }
export interface ComparativeWindow { axis: 'xAxis' | 'yAxis'; total: number; count: number; active: boolean; categoryZoom: boolean; stride: number }
export type MeasureText = (text: string, style: DataRecord) => TextSize;

export function comparativeWindow(option: DataRecord, plot: TextSize, measure: MeasureText): ComparativeWindow {
    const first = (value: unknown) => record(Array.isArray(value) ? value[0] : value);
    const axis = first(option.yAxis).type === 'category' ? 'yAxis' : 'xAxis';
    const category = first(option[axis]), labels = Array.isArray(category.data) ? category.data : [];
    const zoom = Array.isArray(option.dataZoom) ? option.dataZoom : option.dataZoom ? [option.dataZoom] : [];
    const axisKeys = ['xAxis', 'yAxis', 'singleAxis', 'radiusAxis', 'angleAxis'].flatMap(name => ['Index', 'Id', 'Name'].map(suffix => name + suffix));
    const categoryZoom = zoom.some(value => {
        const item = record(value), targetsCategory = ['Index', 'Id', 'Name'].some(suffix => {
            const target = item[axis + suffix];
            return target != null && target !== false && target !== 'none' && (!Array.isArray(target) || target.length > 0);
        });
        return targetsCategory || !axisKeys.some(key => item[key] != null) && (item.orient === 'vertical' ? axis === 'yAxis' : axis === 'xAxis');
    });
    const series = Array.isArray(option.series) ? option.series : [];
    const horizontal = axis === 'yAxis';
    let stride = 1;
    for (const [seriesIndex, value] of series.entries()) {
        const item = record(value), label = record(item.label);
        if (typeof item.barWidth === 'number' && Number.isFinite(item.barWidth)) stride = Math.max(stride, item.barWidth + 8);
        if (!label.show) continue;
        const radians = Number(label.rotate || 0) * Math.PI / 180;
        let measureFormatter = typeof label.formatter === 'function';
        for (const [dataIndex, value] of (Array.isArray(item.data) ? item.data : []).entries()) {
            const point = record(value), style = record(item.itemStyle), params = { componentType: 'series', componentSubType: 'bar', componentIndex: seriesIndex, seriesType: 'bar', seriesIndex, seriesId: item.id, seriesName: item.name, name: point.rawName, dataIndex, data: point, value: point.value, color: style.color, borderColor: style.borderColor, dimensionNames: ['x', 'y'], encode: { x: [0], y: [1] }, $vars: ['seriesName', 'name', 'value'] };
            let text = point.rawValue ?? point.value ?? '—';
            // 测量早于图表挂载，用户格式器可能依赖图表运行时才有的参数。
            if (measureFormatter && typeof label.formatter === 'function') {
                try { text = label.formatter(params); } catch { measureFormatter = false; }
            }
            const size = measure(String(text ?? ''), label);
            const width = Math.abs(Math.cos(radians)) * size.width + Math.abs(Math.sin(radians)) * size.height;
            const height = Math.abs(Math.sin(radians)) * size.width + Math.abs(Math.cos(radians)) * size.height;
            stride = Math.max(stride, (horizontal ? height : width) + 8);
        }
    }
    const axisLabel = record(category.axisLabel);
    if (axisLabel.show !== false) {
        const radians = Number(axisLabel.rotate || 0) * Math.PI / 180;
        for (const [index, value] of labels.entries()) {
            const formatted = typeof axisLabel.formatter === 'function' ? axisLabel.formatter(value, index) : typeof axisLabel.formatter === 'string' ? axisLabel.formatter.replaceAll('{value}', String(value)) : value;
            const text = String(formatted ?? '');
            const size = measure(text, axisLabel);
            const width = Math.abs(Math.cos(radians)) * size.width + Math.abs(Math.sin(radians)) * size.height;
            const height = Math.abs(Math.sin(radians)) * size.width + Math.abs(Math.cos(radians)) * size.height;
            stride = Math.max(stride, (horizontal ? height : width) + 8);
        }
    }
    const available = horizontal ? plot.height : plot.width;
    const count = categoryZoom || !labels.length ? labels.length : available > 0 ? Math.max(1, Math.min(labels.length, Math.floor(available / stride))) : 1;
    return { axis, total: labels.length, count, active: count > 0 && count < labels.length, categoryZoom, stride };
}

export function comparativeWindowOption(option: DataRecord, window: Omit<ComparativeWindow, 'stride'>, first: number): DataRecord {
    if (window.categoryZoom) {
        const axis = option[window.axis];
        const preventAxisOverlap = (value: unknown) => {
            const source = record(value), label = record(source.axisLabel);
            return { ...source, axisLabel: { ...label, hideOverlap: label.hideOverlap ?? true } };
        };
        const series = Array.isArray(option.series) ? option.series.map(value => {
            const item = record(value), layout = item.labelLayout;
            const sized = { ...item, barMaxWidth: item.barMaxWidth ?? '80%' };
            if (typeof layout === 'function' || (layout != null && (typeof layout !== 'object' || Array.isArray(layout)))) return sized;
            const current = record(layout);
            return { ...sized, labelLayout: { ...current, hideOverlap: current.hideOverlap ?? true } };
        }) : option.series;
        return { ...option, [window.axis]: Array.isArray(axis) ? axis.map((value, index) => index ? value : preventAxisOverlap(value)) : preventAxisOverlap(axis), series };
    }
    if (!window.active) return option;
    const start = Math.max(0, Math.min(first, window.total - window.count));
    const zoom = Array.isArray(option.dataZoom) ? option.dataZoom : option.dataZoom ? [option.dataZoom] : [];
    return { ...option, dataZoom: [...zoom, {
        id: '__glrich_comparative_window', type: 'inside', [window.axis + 'Index']: 0,
        startValue: start, endValue: start + window.count - 1, filterMode: 'filter',
        zoomOnMouseWheel: false, moveOnMouseWheel: false, moveOnMouseMove: false, preventDefaultMouseMove: false
    }] };
}
