import type { SceneCameraFeedService } from '@w3d/engine';
import type { InsightTheme } from '../../../../charts/analysis/theme-types';

export type FeedService = SceneCameraFeedService;
export type FeedHandle = ReturnType<FeedService['registerView']>;
export type FeedState = ReturnType<FeedHandle['getStatus']>;
export type FeedSource = ReturnType<FeedService['getSources']>[number];
export type FeedRect = NonNullable<ReturnType<Parameters<FeedService['registerView']>[1]['getRect']>>;
export interface FeedScene { getRuntimeService(name: string): unknown }
export interface SceneViewOption {
    heading: string; themePreset: InsightTheme; density: string; dataMode: 'pending' | 'sample' | 'bound';
    sceneRef: string; viewRef: string; showSourcePicker: boolean; showStatus: boolean;
    currentSubject: string | null; hasFrame: boolean;
}
export interface FeedSnapshot { sources: FeedSource[]; selected: string; status: FeedState | null; error: string }
export const emptyFeed = (): FeedSnapshot => ({ sources: [], selected: '', status: null, error: '' });
export function feedMessage(mode: SceneViewOption['dataMode'], state: FeedSnapshot, sceneMessage: string) {
    if (mode === 'pending') return '待接入三维画面来源';
    if (mode === 'sample') return '示例面板 · 未连接真实画面';
    if (sceneMessage) return sceneMessage;
    if (!state.selected) return state.sources.length > 1 ? '请选择画面来源' : '场景尚未注册画面来源';
    if (!state.status?.hasFrame) return '等待来源首帧';
    return state.status.offline ? '来源离线 · 保留末帧' : state.status.paused ? '已暂停 · 保留末帧' : '';
}
