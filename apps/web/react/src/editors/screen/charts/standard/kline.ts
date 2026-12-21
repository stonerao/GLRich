import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { legendWithData } from '../../runtime/echarts/legend';
import { chartData, display, list, numberOf } from './data';
import { klinePeriodAllowed, klinePeriodChoices, klineSourceInterval, readKLineMA } from './kline/model';
import { createKLineCalendar, type KLineTime } from './kline/calendar';
import { formatKLineTooltip } from './kline/tooltip';

export interface OHLCRow { time: unknown; open: number | null; close: number | null; low: number | null; high: number | null; volume: number | null; row: DataRecord; dataIndex: number }
export const klinePeriods = klinePeriodChoices.map(item => item.value);

function movingAverage(rows: OHLCRow[], period: number): (number | null)[] {
    if (period > rows.length) return rows.map(() => null);
    if (period === 1) return rows.map(row => row.close === null ? null : Number(row.close.toFixed(2)));
    let sum = 0, correction = 0, magnitude = 0, magnitudeCorrection = 0, operationMagnitude = 0, missing = 0, changes = 0;
    const uniform = new Map<number, number>();
    const add = (value: number) => {
        const next = sum + value;
        correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
        sum = next;
    };
    const addMagnitude = (value: number) => {
        operationMagnitude += Math.abs(value);
        const next = magnitude + value;
        magnitudeCorrection += Math.abs(magnitude) >= Math.abs(value) ? (magnitude - next) + value : (value - next) + magnitude;
        magnitude = next;
    };
    const originalWindow = (end: number) => {
        let value = 0;
        for (let index = end - period + 1; index <= end; index++) value += rows[index].close!;
        return Number((value / period).toFixed(2));
    };
    return rows.map((row, index) => {
        if (index > 0 && rows[index - 1].close !== row.close) changes++;
        if (index >= period) {
            const previous = rows[index - period].close;
            if (previous !== rows[index - period + 1].close) changes--;
            if (previous === null) missing--;
            else { add(-previous); addMagnitude(-Math.abs(previous)); }
        }
        if (row.close === null) missing++;
        else { add(row.close); addMagnitude(Math.abs(row.close)); }
        // 定期重建窗口，避免已移出的极大数留下长期浮点残差。
        if (index >= period && (index + 1) % period === 0) {
            sum = 0; correction = 0; magnitude = 0; magnitudeCorrection = 0; operationMagnitude = 0;
            for (let current = index - period + 1; current <= index; current++) {
                const value = rows[current].close;
                if (value !== null) { add(value); addMagnitude(Math.abs(value)); }
            }
        }
        if (index < period - 1 || missing) return null;
        const average = (sum + correction) / period, scaled = average * 100;
        const margin = (period + index * 2 + 8) * Number.EPSILON * Math.max(0, magnitude + magnitudeCorrection, operationMagnitude) / period * 100 + Math.abs(scaled) * Number.EPSILON * 2;
        // 接近半分位时，增量浮点运算可能与旧版逐窗相加的两位结果不同。
        if (!Number.isFinite(average) || !Number.isFinite(margin) || Math.abs(scaled - Math.floor(scaled) - .5) <= margin) {
            if (changes === 0) {
                const value = row.close!, cached = uniform.get(value);
                if (cached !== undefined) return cached;
                const result = originalWindow(index);
                if (uniform.size >= 16) uniform.delete(uniform.keys().next().value!);
                uniform.set(value, result);
                return result;
            }
            return originalWindow(index);
        }
        return Number(average.toFixed(2));
    });
}

export function klineRows(component: ScreenComponent, period = String(record(component.option.period).current || 'day')) {
    const data = chartData(component), fields = Object.fromEntries(['time', 'open', 'close', 'low', 'high', 'volume'].map((name, index) => [name, data.channel(name, data.dimensions[index] || name)]));
    const raw: OHLCRow[] = data.rows.map((row, index) => ({ row, dataIndex: data.sourceIndices[index], time: data.value(row, fields.time), ...Object.fromEntries(['open', 'close', 'low', 'high', 'volume'].map(name => [name, numberOf(data.value(row, fields[name]))])) })) as OHLCRow[];
    const timeZone = String(record(component.option.period).timeZone || 'UTC');
    let calendar: ReturnType<typeof createKLineCalendar>;
    try { calendar = createKLineCalendar(timeZone); }
    catch { return { rows: raw, grouped: false, warning: '周期时区无效，保留原始记录；请填写有效的 IANA 时区。' }; }
    const times = raw.map(row => calendar.parse(row.time));
    if (!klinePeriods.includes(period)) return { rows: raw, grouped: false, warning: raw.length ? '所选周期不受支持，当前显示原始记录。' : '' };
    if (times.some(time => !time)) return { rows: raw, grouped: false, warning: raw.length ? '时间字段含无法确定的时刻，保留原始记录；周期聚合需要 ISO 日期或毫秒时间戳。' : '' };
    if (!klinePeriodAllowed(component.option, period)) return { rows: raw, grouped: false, warning: raw.length ? '来源周期不能直接汇总为所选周期，当前显示原始记录；请选择兼容周期。' : '' };
    if (period === 'minute' && times.some(time => time?.dateOnly)) return { rows: raw, grouped: false, warning: raw.length ? '部分来源时间只有日期，不能生成分时数据；当前显示原始记录。' : '' };
    const groups = new Map<string, { label: string; values: OHLCRow[] }>();
    raw.map((row, index) => ({ row, time: times[index] as KLineTime })).sort((a, b) => timeZone === 'UTC'
        ? a.time.timestamp - b.time.timestamp || a.row.dataIndex - b.row.dataIndex
        : a.time.day.localeCompare(b.time.day) || Number(b.time.dateOnly) - Number(a.time.dateOnly) || a.time.timestamp - b.time.timestamp || a.row.dataIndex - b.row.dataIndex
    ).forEach(({ row, time }) => {
        const { key, label } = calendar.bucket(time, period);
        if (!groups.has(key)) groups.set(key, { label, values: [] });
        groups.get(key)!.values.push(row);
    });
    const rows: OHLCRow[] = [...groups.values()].map(({ label, values }) => {
        let complete = true, volumeComplete = true, low = Infinity, high = -Infinity, volume = 0;
        for (const row of values) {
            if (row.open === null || row.close === null || row.low === null || row.high === null) complete = false;
            if (row.low !== null) low = Math.min(low, row.low);
            if (row.high !== null) high = Math.max(high, row.high);
            if (row.volume === null) volumeComplete = false;
            else volume += row.volume;
        }
        return { time: label, open: complete ? values[0].open : null, close: complete ? values[values.length - 1].close : null,
            low: complete ? low : null, high: complete ? high : null,
            volume: volumeComplete ? volume : null,
            row: { records: values.map(row => row.row), period, timeZone }, dataIndex: values[0].dataIndex };
    });
    return { rows, grouped: true, warning: '' };
}

export function kline(component: ScreenComponent, option: DataRecord): DataRecord {
    const { rows, warning } = klineRows(component), ma = readKLineMA(option), templates = list(option.series), periods = ma.periods.map(Number).filter(value => Number.isInteger(value) && value > 0), colors = ma.colors;
    const series: DataRecord[] = [{ ...templates.find(item => item.type === 'candlestick'), type: 'candlestick', name: 'K线', data: rows.map(row => ({ value: [row.open, row.close, row.low, row.high], rawValue: [row.open, row.close, row.low, row.high], row: row.row, originalIndex: row.dataIndex })) }];
    if (ma.show) periods.forEach((period, index) => {
        const color = colors[index % Math.max(1, colors.length)];
        series.push({ type: 'line', name: 'MA' + period, smooth: true, symbol: 'none', lineStyle: { color, width: 1 }, itemStyle: { color }, data: movingAverage(rows, period) });
    });
    const zoom = Array.isArray(option.dataZoom) ? option.dataZoom : record(option.dataZoom).show === false ? [] : [{ type: 'inside', start: 50, end: 100 }, { type: 'slider', start: 50, end: 100, bottom: 10 }];
    const plot = list(option.grid)[0] || {}, height = Math.max(1, component.attr.h - 36), pixels = (value: unknown, fallback: number) => typeof value === 'string' && value.endsWith('%') ? parseFloat(value) * height / 100 : numberOf(value) ?? fallback;
    const top = pixels(plot.top, 60), bottom = Math.max(pixels(plot.bottom, 60), zoom.some(item => record(item).type === 'slider' && record(item).show !== false) ? 84 : 50), plotHeight = Math.max(1, Math.min(pixels(plot.height, height - top - bottom), height - top - bottom));
    const yAxis = list(option.yAxis)[0] || {}, splitArea = record(yAxis.splitArea);
    return { ...option, dataset: undefined, series, grid: [{ ...plot, top, bottom, height: plotHeight }], xAxis: [{ ...list(option.xAxis)[0], type: 'category', data: rows.map(row => display(row.time)) }], yAxis: [{ ...yAxis, type: 'value', scale: true, splitArea: { ...splitArea, areaStyle: { color: ['rgba(255,255,255,0.015)', 'rgba(255,255,255,0.035)'], ...record(splitArea.areaStyle) } } }], dataZoom: zoom,
        legend: legendWithData(option.legend, series.map(item => item.name), { sourceLegend: component.option.legend, sourceSeries: component.option.series, series }), __periodWarning: warning,
        __periodSourceNotice: !warning && rows.length ? klineSourceInterval(component.option) === 'unknown' ? '来源周期未声明；周期汇总仅基于已加载记录，不能确认更细周期的数据是否存在。' : '仅汇总已加载记录，不代表完整周期或交易日历。' : '',
        tooltip: { ...record(option.tooltip), formatter: (input: unknown) => formatKLineTooltip(rows, input) } };
}
