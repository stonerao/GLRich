import { normalizeTrendDisplay, trendStats, type TrendDisplay, type TrendPoint } from '../../core/index.js';
import type { ActiveAlarm, AlarmHistoryRecord } from '../../runtime/alarms/runtime.js';

export interface TrendScale {
    min: number;
    max: number;
}
export interface TrendSeries {
    name: string;
    series: TrendPoint[];
    display: TrendDisplay;
    color: string;
    stats: ReturnType<typeof trendStats>;
}
export const trendPalette = ['#60a5fa', '#34d399', '#f59e0b', '#f97316', '#a78bfa', '#f472b6', '#22d3ee', '#fb7185'];
export const trendFormat = (value: number | null, precision = 2) => (value === null ? '—' : value.toFixed(precision));
export function trendSeries(name: string, series: TrendPoint[], setting: unknown, index: number): TrendSeries {
    const display = normalizeTrendDisplay(setting);
    return {
        name,
        series,
        display,
        color: display.color || trendPalette[index % trendPalette.length],
        stats: trendStats(series)
    };
}
export function trendScale(rows: readonly TrendSeries[]): TrendScale {
    let min = Infinity,
        max = -Infinity;
    for (const row of rows)
        for (const value of [
            ...row.series.map((point) => point.value),
            row.display.minThreshold,
            row.display.maxThreshold
        ]) {
            if (value !== null) {
                min = Math.min(min, value);
                max = Math.max(max, value);
            }
        }
    return min === Infinity ? { min: 0, max: 1 } : { min, max: min === max ? min + 1 : max };
}
export function trendExtent(rows: readonly TrendSeries[]) {
    let start = Infinity,
        end = -Infinity;
    for (const row of rows)
        for (const point of row.series) {
            start = Math.min(start, point.timestamp);
            end = Math.max(end, point.timestamp);
        }
    return start === Infinity ? { start: 0, end: 1 } : { start, end: start === end ? end + 1 : end };
}
export const trendX = (timestamp: number, extent: { start: number; end: number }, width = 320) =>
    ((timestamp - extent.start) / Math.max(1, extent.end - extent.start)) * width;
export const trendY = (value: number, scale: TrendScale, height = 140, offset = 0) =>
    Math.max(6, height - ((value - scale.min) / (scale.max - scale.min || 1)) * (height - 12) - 6 - offset);
export function trendPoints(
    row: TrendSeries,
    scale: TrendScale,
    extent: { start: number; end: number },
    height = 140,
    offset = 0,
    averageWindow = 1
) {
    if (row.series.length < 2) return '';
    let sum = 0;
    return row.series
        .map((point, index) => {
            sum += point.value;
            if (index >= averageWindow) sum -= row.series[index - averageWindow].value;
            return (
                trendX(point.timestamp, extent) +
                ',' +
                trendY(sum / Math.min(index + 1, averageWindow), scale, height, offset)
            );
        })
        .join(' ');
}
export function trendAlarmGeometry(
    row: TrendSeries,
    history: readonly AlarmHistoryRecord[],
    active: readonly ActiveAlarm[],
    rules: ReadonlyMap<string, string>,
    scale: TrendScale,
    extent: { start: number; end: number },
    height: number,
    offset = 0
) {
    const matches = (alarm: ActiveAlarm) => (alarm.variableName || rules.get(alarm.ruleId)) === row.name;
    const resolved = new Set(['cleared', 'recovered', 'cleared-manual']);
    const intervals = history
        .filter((event) => matches(event) && resolved.has(event.status))
        .map((event) => ({
            key: event.entryId,
            start: event.triggeredAt,
            end: event.eventAt,
            severity: event.severity,
            title: event.ruleName
        }));
    for (const alarm of active.filter(matches))
        intervals.push({
            key: alarm.id,
            start: alarm.triggeredAt,
            end: extent.end,
            severity: alarm.severity,
            title: alarm.ruleName
        });
    const bands = intervals
        .filter((item) => item.start <= extent.end && item.end >= extent.start)
        .map((item) => ({
            ...item,
            x: trendX(Math.max(item.start, extent.start), extent),
            width: Math.max(
                2,
                trendX(Math.min(item.end, extent.end), extent) - trendX(Math.max(item.start, extent.start), extent)
            )
        }));
    const markers = history
        .filter(
            (event) =>
                matches(event) &&
                (event.status === 'triggered' || resolved.has(event.status)) &&
                event.eventAt >= extent.start &&
                event.eventAt <= extent.end
        )
        .slice(0, 20)
        .map((event) => {
            const closest = row.series.reduce<TrendPoint | null>(
                (nearest, point) =>
                    !nearest || Math.abs(point.timestamp - event.eventAt) < Math.abs(nearest.timestamp - event.eventAt)
                        ? point
                        : nearest,
                null
            );
            return {
                key: event.entryId,
                x: trendX(event.eventAt, extent),
                y: trendY(closest?.value ?? 0, scale, height, offset),
                severity: event.status === 'triggered' ? event.severity : 'resolved',
                text:
                    event.ruleName +
                    ' · ' +
                    (event.status === 'triggered' ? '触发' : '恢复') +
                    ' · ' +
                    new Date(event.eventAt).toLocaleTimeString('zh-CN', { hour12: false })
            };
        });
    return { bands, markers };
}
