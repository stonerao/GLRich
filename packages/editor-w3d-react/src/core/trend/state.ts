import { asRecord } from '../document.js';
import type { Config } from '../types.js';

export interface TrendPoint extends Config { timestamp: number; value: number }
export interface TrendSettings extends Config {
    isPaused: boolean; retainedPoints: number; archiveRetainedPoints: number; selectedWindow: string; selectedVariables: string[];
    comparisonMode: 'overlay' | 'stacked'; followLatest: boolean; playbackProgress: number; customRangeStart: number | null; customRangeEnd: number | null;
    playbackState: Config & { isPlaying: boolean; speed: number; lastAppliedAt: number | null };
}
export interface TrendDisplay extends Config { unit: string; axis: 'left' | 'right'; group: string; color: string; precision: number; minThreshold: number | null; maxThreshold: number | null }
export interface TrendAnalysis extends Config { showAverageLine: boolean; showMinMaxMarkers: boolean; showThresholdLines: boolean; movingAverageWindow: number; playbackProjectionEnabled: boolean; playbackStepPercent: number }
export interface TrendState extends Config { seriesMap: Record<string, TrendPoint[]>; historySeriesMap: Record<string, TrendPoint[]>; settings: TrendSettings; variableDisplaySettings: Record<string, TrendDisplay>; analysisSettings: TrendAnalysis }
export const trendWindows: Record<string, number> = { '5m': 300000, '15m': 900000, '1h': 3600000, '6h': 21600000, '24h': 86400000, all: 0, custom: 0 };
export const trendNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
const bounded = (value: unknown, fallback: number, min: number, max: number) => { const number = trendNumber(value); return number === null ? fallback : Math.max(min, Math.min(max, number)); };
export const trendTimestamp = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const timestamp = value instanceof Date ? value.getTime() : new Date(value as string | number).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
};
export function normalizeTrendSettings(value: unknown): TrendSettings {
    const raw = asRecord(value), playback = asRecord(raw.playbackState);
    return { ...raw, isPaused: raw.isPaused === true, retainedPoints: Math.round(bounded(raw.retainedPoints, 120, 20, 1000)), archiveRetainedPoints: Math.round(bounded(raw.archiveRetainedPoints, 5000, 200, 50000)),
        selectedWindow: typeof raw.selectedWindow === 'string' && Object.hasOwn(trendWindows, raw.selectedWindow) ? raw.selectedWindow : '15m',
        selectedVariables: Array.isArray(raw.selectedVariables) ? [...new Set(raw.selectedVariables.filter((name): name is string => typeof name === 'string'))] : [],
        comparisonMode: raw.comparisonMode === 'stacked' ? 'stacked' : 'overlay', followLatest: raw.followLatest !== false, playbackProgress: bounded(raw.playbackProgress, 100, 0, 100),
        customRangeStart: trendTimestamp(raw.customRangeStart), customRangeEnd: trendTimestamp(raw.customRangeEnd),
        playbackState: { ...playback, isPlaying: playback.isPlaying === true, speed: bounded(playback.speed, 1, 0.25, 8), lastAppliedAt: trendTimestamp(playback.lastAppliedAt) } };
}
export function normalizeTrendDisplay(value: unknown): TrendDisplay {
    const raw = asRecord(value);
    return { ...raw, unit: String(raw.unit ?? ''), axis: raw.axis === 'right' ? 'right' : 'left', group: String(raw.group ?? ''), color: String(raw.color ?? ''), precision: Math.round(bounded(raw.precision, 2, 0, 6)), minThreshold: trendNumber(raw.minThreshold), maxThreshold: trendNumber(raw.maxThreshold) };
}
export function normalizeTrendAnalysis(value: unknown): TrendAnalysis {
    const raw = asRecord(value);
    return { ...raw, showAverageLine: raw.showAverageLine !== false, showMinMaxMarkers: raw.showMinMaxMarkers !== false, showThresholdLines: raw.showThresholdLines !== false,
        movingAverageWindow: Math.round(bounded(raw.movingAverageWindow, 5, 2, 60)), playbackProjectionEnabled: raw.playbackProjectionEnabled !== false, playbackStepPercent: Math.round(bounded(raw.playbackStepPercent, 5, 1, 25)) };
}
function seriesMap(value: unknown, retained: number): Record<string, TrendPoint[]> {
    return Object.fromEntries(Object.entries(asRecord(value)).map(([name, rows]) => [name, (Array.isArray(rows) ? rows : []).flatMap(row => {
        const point = asRecord(row), timestamp = trendTimestamp(point.timestamp), value = trendNumber(point.value);
        return timestamp === null || value === null ? [] : [{ ...point, timestamp, value }];
    }).sort((a, b) => a.timestamp - b.timestamp).slice(-retained)]));
}
export function normalizeTrendState(value: unknown): TrendState {
    const raw = asRecord(value), settings = normalizeTrendSettings(raw.settings);
    return { ...raw, seriesMap: seriesMap(raw.seriesMap, settings.retainedPoints), historySeriesMap: seriesMap(raw.historySeriesMap ?? raw.seriesMap, settings.archiveRetainedPoints), settings,
        variableDisplaySettings: Object.fromEntries(Object.entries(asRecord(raw.variableDisplaySettings)).map(([name, setting]) => [name, normalizeTrendDisplay(setting)])), analysisSettings: normalizeTrendAnalysis(raw.analysisSettings) };
}
export function trendStats(series: readonly TrendPoint[]) {
    const values = series.map(point => point.value), first = series[0] ?? null, latest = series.at(-1) ?? null;
    return { min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null,
        average: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null, delta: first && latest ? latest.value - first.value : null,
        firstPoint: first, latestPoint: latest, pointCount: values.length };
}
