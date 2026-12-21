import type { VariableRuntime } from '@w3d/variables';
import type { Config } from '../../core/types.js';
import { asRecord } from '../../core/document.js';
import { normalizeTrendAnalysis, normalizeTrendDisplay, normalizeTrendSettings, normalizeTrendState, trendNumber, trendStats, trendTimestamp, trendWindows, type TrendPoint } from '../../core/trend/state.js';

export function createTrendRuntime(variables: VariableRuntime, payload?: unknown, now = Date.now) {
    let state = normalizeTrendState(payload), adopted = payload, disposed = false, projecting = false;
    state.settings.playbackState.isPlaying = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const listeners = new Set<() => void>(), live = new Map<string, unknown>(), projected = new Set<string>();
    const publish = () => { if (!disposed) for (const listener of listeners) listener(); };
    const history = (name: string): TrendPoint[] => Array.isArray(state.historySeriesMap[name]) ? state.historySeriesMap[name] : [];
    const extent = () => {
        let min = Infinity, max = -Infinity;
        for (const points of Object.values(state.historySeriesMap)) for (const point of points) { min = Math.min(min, point.timestamp); max = Math.max(max, point.timestamp); }
        const current = now(); return min === Infinity ? { min: current, max: current } : { min, max };
    };
    const timestamp = () => { const { min, max } = extent(); return state.settings.followLatest ? max : min + (max - min) * state.settings.playbackProgress / 100; };
    const range = () => {
        const { min, max } = extent(), settings = state.settings;
        if (settings.selectedWindow === 'custom') { const start = settings.customRangeStart ?? Math.max(min, max - 3600000), end = settings.customRangeEnd ?? max; return { start: Math.min(start, end), end: Math.max(start, end) }; }
        const duration = trendWindows[settings.selectedWindow];
        const end = timestamp(); return duration ? { start: end - duration, end } : { start: min, end: max };
    };
    const inRange = (name: string, start: number | null, end: number | null) => history(name).filter(point => (start === null || point.timestamp >= start) && (end === null || point.timestamp <= end));
    const valueAt = (name: string, at = timestamp()) => {
        const points = history(name); let nearest: TrendPoint | null = null;
        for (const point of points) if (!nearest || Math.abs(point.timestamp - at) < Math.abs(nearest.timestamp - at)) nearest = point;
        return nearest;
    };
    const append = (name: string, value: unknown, at = now()) => {
        const number = trendNumber(value); if (disposed || number === null) return null;
        const point = { timestamp: trendTimestamp(at) ?? now(), value: number }, recent = Array.isArray(state.seriesMap[name]) ? state.seriesMap[name] : [];
        state = { ...state, seriesMap: { ...state.seriesMap, [name]: [...recent, point].sort((a, b) => a.timestamp - b.timestamp).slice(-state.settings.retainedPoints) },
            historySeriesMap: { ...state.historySeriesMap, [name]: [...history(name), point].sort((a, b) => a.timestamp - b.timestamp).slice(-state.settings.archiveRetainedPoints) } };
        publish(); return point;
    };
    const stopTimer = () => { clearInterval(timer); timer = undefined; };
    const restore = (names: Iterable<string> = projected) => {
        projecting = true;
        try { for (const name of names) {
            if (variables.get({ scope: 'project', name }) && live.has(name)) variables.setValue({ scope: 'project', name }, structuredClone(live.get(name)), { origin: 'trend-playback' });
            live.delete(name); projected.delete(name);
        } } finally { projecting = false; }
    };
    const project = () => {
        if (disposed) return;
        if (state.settings.followLatest || !state.analysisSettings.playbackProjectionEnabled) { restore(); return; }
        restore([...projected].filter(name => !state.settings.selectedVariables.includes(name)));
        projecting = true;
        try {
            for (const name of state.settings.selectedVariables) {
                const variable = variables.get({ scope: 'project', name }), point = valueAt(name);
                if (!variable || !point) continue;
                if (!live.has(name)) live.set(name, structuredClone(variable.value));
                projected.add(name); variables.setValue(variable.ref, point.value, { origin: 'trend-playback' });
            }
        } finally { projecting = false; }
        state = { ...state, settings: { ...state.settings, playbackState: { ...state.settings.playbackState, lastAppliedAt: now() } } };
    };
    const configure = (patch: Config) => {
        if (disposed) return;
        const settings = normalizeTrendSettings({ ...state.settings, ...patch, playbackState: { ...state.settings.playbackState, ...asRecord(patch.playbackState) } });
        if (settings.followLatest) { settings.playbackProgress = 100; settings.playbackState.isPlaying = false; stopTimer(); }
        if (!settings.playbackState.isPlaying) stopTimer();
        state = { ...state, settings, seriesMap: Object.fromEntries(Object.entries(state.seriesMap).map(([name, points]) => [name, points.slice(-settings.retainedPoints)])),
            historySeriesMap: Object.fromEntries(Object.entries(state.historySeriesMap).map(([name, points]) => [name, points.slice(-settings.archiveRetainedPoints)])) };
        project(); publish();
    };
    const progress = (value: number) => configure({ playbackProgress: value, followLatest: false });
    const off = variables.subscribe(change => {
        if (disposed || projecting) return;
        if (change.type === 'remove' && change.ref) { live.delete(change.ref.name); projected.delete(change.ref.name); state = { ...state }; publish(); return; }
        const changed = change.variable ? [change.variable] : variables.list('project');
        for (const variable of changed) {
            if (variable.ref.scope !== 'project') continue;
            if (projected.has(variable.ref.name)) live.set(variable.ref.name, structuredClone(variable.value));
            if (!state.settings.isPaused) append(variable.ref.name, variable.value, variable.updatedAt ?? change.meta.timestamp);
        }
        state = { ...state }; publish();
    });
    for (const variable of variables.list('project')) if (!history(variable.ref.name).length && !state.settings.isPaused) append(variable.ref.name, variable.value, variable.updatedAt ?? now());
    return {
        getSnapshot: () => state,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        getSeries: (name: string) => Array.isArray(state.seriesMap[name]) ? state.seriesMap[name] : [],
        getHistorySeries: history, getSeriesInRange: inRange,
        getSeriesForActiveRange(name: string) { const query = range(); return inRange(name, query.start, query.end); },
        getValueAtTimestamp: valueAt, getTimelineExtent: extent, getPlaybackTimestamp: timestamp, getActiveQueryRange: range,
        getStats(name: string) { const query = range(); return trendStats(inRange(name, query.start, query.end)); },
        appendPoint: append, configure, setPlaybackProgress: progress,
        stepPlayback(delta = state.analysisSettings.playbackStepPercent) { progress(state.settings.playbackProgress + delta); return state.settings.playbackProgress; },
        setAnalysis(patch: Config) { if (disposed) return; state = { ...state, analysisSettings: normalizeTrendAnalysis({ ...state.analysisSettings, ...patch }) }; project(); publish(); },
        setDisplay(name: string, patch: Config) { if (disposed) return; state = { ...state, variableDisplaySettings: { ...state.variableDisplaySettings, [name]: normalizeTrendDisplay({ ...state.variableDisplaySettings[name], ...patch }) } }; publish(); },
        setCustomRange(start: unknown, end: unknown) { configure({ selectedWindow: 'custom', customRangeStart: trendTimestamp(start), customRangeEnd: trendTimestamp(end) }); },
        setPlaying(playing: boolean) {
            if (disposed) return; stopTimer();
            configure({ followLatest: playing ? false : state.settings.followLatest, playbackState: { isPlaying: playing } });
            if (playing) timer = setInterval(() => { progress(state.settings.playbackProgress + state.analysisSettings.playbackStepPercent * state.settings.playbackState.speed); if (state.settings.playbackProgress >= 100) configure({ followLatest: true }); }, 600);
        },
        syncPlaybackProjection() { project(); publish(); },
        clearSeries(name?: string) {
            if (disposed) return; restore(); stopTimer();
            const recent = { ...state.seriesMap }, archived = { ...state.historySeriesMap };
            if (name === undefined) { for (const key of Object.keys(recent)) delete recent[key]; for (const key of Object.keys(archived)) delete archived[key]; }
            else { delete recent[name]; delete archived[name]; }
            state = { ...state, seriesMap: recent, historySeriesMap: archived, settings: { ...state.settings, followLatest: true, playbackProgress: 100, playbackState: { ...state.settings.playbackState, isPlaying: false } } }; publish();
        },
        exportCsv(names: readonly string[], start: number | null = null, end: number | null = null) {
            const rows = ['variableName,timestamp,localTime,value'];
            for (const name of names) for (const point of inRange(name, start, end)) rows.push([name, new Date(point.timestamp).toISOString(), new Date(point.timestamp).toLocaleString('zh-CN', { hour12: false }), point.value].map(value => '"' + String(value).replaceAll('"', '""') + '"').join(','));
            return rows.join('\n');
        },
        serialize: () => structuredClone(state),
        acceptAuthorState(next: unknown) { if (!disposed) adopted = next; },
        adopt(next: unknown) { if (disposed || adopted === next) return; restore(); stopTimer(); adopted = next; state = normalizeTrendState(next); state.settings.playbackState.isPlaying = false; publish(); },
        dispose() { if (disposed) return; stopTimer(); off(); restore(); disposed = true; adopted = undefined; state = normalizeTrendState(undefined); listeners.clear(); },
        getResourceStats: () => ({ timer: timer === undefined ? 0 : 1, projectedVariables: projected.size, subscribed: disposed ? 0 : 1 })
    };
}
