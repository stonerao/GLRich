import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { findComponentById, type InsightTimeMessage } from '@w3d/screen-core';
import { readToken } from '../../../../../../../api/client';
import { usePageControlContext, useComponentEvent } from '../../../../../data/provider';
import { useInsightScope, useInsightValue } from '../../../../../charts/analysis/scope';
import { useVideoScene } from '../../../../../monitor/video/scene';
import { useControlClock, usePageVisibility } from '../../../../../controls/clock';
import { useRuntimeOutputs } from '../../../../../runtime/useOutputs';
import type { ScreenRendererProps } from '../../../../../types';
import { option as defaults } from '../defaults';
import { frameAt, historyFrames, historyRange, type SceneTimeOption } from '../model';
import { HistoryBinding } from './binding';

const initial = { mode: 'live' as 'live' | 'history', cursor: null as number | null, playing: false, externalPlaying: false, speed: 1, from: null as number | null, to: null as number | null };
export function useHistory(props: ScreenRendererProps) {
    const { component, editing, interacting, dataState } = props, option = { ...defaults, ...component.option } as SceneTimeOption, context = usePageControlContext(), events = useComponentEvent(component), scope = useInsightScope();
    const actor = readToken(), group = option.timeScope, visible = usePageVisibility(), active = events.enabled && (!editing || interacting === true), scene = useVideoScene(option.sceneRef), message = useInsightValue(scope.timeChannel(group));
    const [stored, setStored] = useState({ owner: context?.scope, actor, state: initial }), state = stored.owner === context?.scope && stored.actor === actor ? stored.state : initial;
    const parsed = useMemo(() => { try { return { frames: option.dataMode === 'pending' ? [] : historyFrames(option.dataset), error: '' }; } catch (reason) { return { frames: [], error: reason instanceof Error ? reason.message : '历史数据无效' }; } }, [option.dataset, option.dataMode]);
    const frames = parsed.frames, range = historyRange(frames, state.from, state.to), inputError = option.dataMode === 'pending' ? '待接入历史数据' : dataState?.error || (dataState?.loading ? '正在加载历史数据…' : parsed.error || (!frames.length ? '当前查询范围没有历史记录' : ''));
    const frame = range && state.cursor !== null && state.cursor >= range[0] && state.cursor <= range[1] ? frameAt(frames, state.cursor) : null;
    const outputs = useRuntimeOutputs(component.id, { currentValue: state.cursor, isPlaying: state.playing || state.externalPlaying, currentSeconds: null, currentDomain: null });
    const latest = useRef({ state, option, range, events, active, scope, context, outputs }); latest.current = { state, option, range, events, active, scope, context, outputs };
    const commit = (patch: Partial<typeof initial>, announce = true) => {
        const current = latest.current, next = { ...current.state, ...patch }; latest.current.state = next; setStored({ owner: current.context?.scope, actor: readToken(), state: next });
        current.outputs({ currentValue: next.cursor, isPlaying: next.playing || next.externalPlaying, currentSeconds: null, currentDomain: null });
        if (!announce) return;
        const data: InsightTimeMessage = { sourceId: component.id, mode: next.mode, range: historyRange(frames, next.from, next.to), cursor: next.cursor, playing: next.playing, timeZone: current.option.timeZone, sample: current.option.dataMode === 'sample' };
        current.scope.publishTime(current.option.timeScope, data);
        if (current.events.enabled) void current.events.emit('dataChange', { type: 'sceneTime', componentId: component.id, value: next.cursor, data });
    };
    const live = () => { if (latest.current.active) commit({ mode: 'live', cursor: null, playing: false, externalPlaying: false }); };
    const seek = (at: number) => { if (latest.current.active) commit({ mode: 'history', cursor: at, externalPlaying: false }); };
    const authored = context && scene.target ? findComponentById(context.document, scene.target.id) : scene.target, enabled = option.dataMode === 'bound' && events.enabled;
    const bindingIdentity = useMemo(() => ({}), [context?.scope, component.id, scene.runtime, scene.target?.id, authored?.option.projectData, authored?.option.projectSource, option.trackerRef, actor, enabled]);
    const currentBinding = useRef(bindingIdentity); currentBinding.current = bindingIdentity;
    const bridge = useMemo(() => new HistoryBinding({ trackerRef: option.trackerRef, getScene: () => enabled ? scene.runtime?.getScene() : null, isCurrent: () => currentBinding.current === bindingIdentity && readToken() === actor, onCleanupError: error => { const current = latest.current; if (current.context?.scope === context?.scope && current.events.enabled && readToken() === actor) void current.events.emit('controlError', { action: 'live', message: error, componentId: component.id }); } }), [bindingIdentity]);
    const binding = useSyncExternalStore(bridge.subscribe, bridge.getSnapshot, bridge.getSnapshot);
    useEffect(() => { bridge.start(); return () => { void bridge.dispose(); }; }, [bridge]);
    useEffect(() => { bridge.update(active && enabled && !inputError && state.mode === 'history' ? frame : null); }, [bridge, active, enabled, inputError, state.mode, frame]);
    useControlClock(enabled && visible, 1000, () => bridge.refresh());
    useEffect(() => {
        if (message?.sourceId === component.id || message?.sample && option.dataMode !== 'sample') return;
        commit({ playing: false, externalPlaying: message?.playing ?? false, mode: message?.mode || 'live', cursor: message?.cursor ?? null }, false);
    }, [message, component.id, option.dataMode, scope]);
    const previousGroup = useRef(group);
    useEffect(() => { if (previousGroup.current !== group) { previousGroup.current = group; commit({ mode: 'live', cursor: null, playing: false, externalPlaying: false }); } }, [group]);
    useEffect(() => () => { const channel = scope.timeChannel(group); if (channel.value?.sourceId === component.id) channel.value = null; }, [scope, group, component.id]);
    useEffect(() => { if (inputError && state.playing) commit({ playing: false }); }, [inputError, state.playing]);
    useEffect(() => { if (binding.applyFailed && state.playing) commit({ playing: false }); }, [binding.applyFailed, state.playing]);
    useEffect(() => { if (!active && state.playing) commit({ playing: false }, false); }, [active, state.playing]);
    useControlClock(state.playing && active && visible, 1000 / state.speed, () => {
        const current = latest.current, next = frames.find(item => item.at > (current.state.cursor ?? -Infinity) && item.at <= (current.range?.[1] ?? Infinity));
        if (next) commit({ mode: 'history', cursor: next.at, externalPlaying: false }); else commit({ playing: false });
    });
    const [now, setNow] = useState(Date.now), updatedAt = dataState?.remote ? dataState.updatedAt || '' : option.updatedAt;
    const freshnessEnabled = option.dataMode === 'bound' && option.staleAfterSeconds > 0 && visible;
    useEffect(() => { if (freshnessEnabled) setNow(Date.now()); }, [freshnessEnabled, updatedAt, option.staleAfterSeconds]);
    useControlClock(freshnessEnabled, 30000, () => setNow(Date.now()));
    const toggle = () => {
        if (!active || inputError || !range) return;
        if (state.externalPlaying) { commit({ playing: false, externalPlaying: false }); return; }
        const cursor = !frame || state.cursor === range[1] ? range[0] : state.cursor;
        commit({ mode: 'history', cursor, playing: state.externalPlaying ? false : !state.playing, externalPlaying: false });
    };
    const setRange = (from: number, to: number) => { if (active) { const start = Math.min(from, to), end = Math.max(from, to); commit({ from: start, to: end, mode: 'history', cursor: Math.min(end, Math.max(start, state.cursor ?? start)), externalPlaying: false }); } };
    const playing = state.playing || state.externalPlaying, error = binding.error || (enabled ? scene.message || (!binding.selected ? '目标场景需要支持历史快照的实体跟踪组件' : '') : '');
    return { option, state, playing, active, frames, range, frame, inputError, error, binding, stale: option.dataMode === 'bound' && option.staleAfterSeconds > 0 && Boolean(updatedAt) && now - Date.parse(updatedAt) > option.staleAfterSeconds * 1000, seek, live, toggle, setRange, speed: (speed: number) => { if (active) commit({ speed }, false); } };
}
