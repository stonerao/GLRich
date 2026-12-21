import { rowsOf, timestamp } from '../../../../charts/analysis/data';
import type { InsightTheme } from '../../../../charts/analysis/types';

export interface HistoryFrame { at: number; entities: Record<string, unknown>[] }
export interface SceneTimeOption {
    heading: string; themePreset: InsightTheme; density: string;
    sceneRef: string; trackerRef: string; timeScope: string; timeZone: string;
    dataMode: 'pending' | 'sample' | 'bound'; dataset: unknown;
    updatedAt: string; staleAfterSeconds: number;
    currentValue: number | null; isPlaying: boolean;
    runtimeMode?: 'generic' | 'industrial'; productionRef?: string;
    currentSeconds?: number | null; currentDomain?: 'operations' | 'production' | null;
    presentation?: 'standard' | 'alumina-sidebar' | 'alumina-cockpit'; timeOrigin?: string;
}
export function historyFrames(dataset: unknown): HistoryFrame[] {
    const seen = new Set<number>();
    return rowsOf(dataset).map((row, index) => {
        const at = timestamp(row.at);
        if (at === null || seen.has(at)) throw new Error(`第 ${index + 1} 帧需要唯一的有效时间 at`);
        if (!Array.isArray(row.entities)) throw new Error(`第 ${index + 1} 帧缺少完整实体数组 entities`);
        const ids = new Set<string>();
        for (const entity of row.entities) {
            const id = typeof entity?.id === 'string' || typeof entity?.id === 'number' && Number.isFinite(entity.id) ? String(entity.id).trim() : '';
            if (!id || ids.has(id)) throw new Error(`第 ${index + 1} 帧存在缺失或重复的实体 id`);
            if (![entity.position?.x, entity.position?.y, entity.position?.z].every(Number.isFinite)) throw new Error(`第 ${index + 1} 帧需要场景本地坐标 position.x/y/z`);
            ids.add(id);
        }
        seen.add(at);
        return { at, entities: row.entities };
    }).sort((a, b) => a.at - b.at);
}
export function frameAt(frames: HistoryFrame[], at: number | null): HistoryFrame | null {
    if (at === null || !frames.length || at < frames[0].at || at > frames[frames.length - 1].at) return null;
    let low = 0, high = frames.length - 1;
    while (low < high) { const middle = Math.ceil((low + high) / 2); if (frames[middle].at <= at) low = middle; else high = middle - 1; }
    return frames[low];
}
export function timeSample() {
    return { source: [0, 1, 2, 3].map(index => ({ at: `2026-10-22T08:0${index}:00+08:00`, entities: [{ id: 'sample-vehicle', name: '示例运输车', type: 'vehicle', position: { x: index * 10, y: 0, z: index * 4 }, data: { status: '运输中' } }] })) };
}
export function historyRange(frames: HistoryFrame[], start: number | null, end: number | null): [number, number] | null {
    if (!frames.length) return null;
    const first = frames[0].at, last = frames[frames.length - 1].at, from = Math.min(last, Math.max(first, start ?? first));
    return [from, Math.max(from, Math.min(last, end ?? last))];
}
export function validateHistoryData(value: unknown) {
    if (!Array.isArray(value) && !Array.isArray((value as { source?: unknown } | null)?.source)) throw Error('请提供数组或包含 source 数组的对象');
    historyFrames(value);
}
