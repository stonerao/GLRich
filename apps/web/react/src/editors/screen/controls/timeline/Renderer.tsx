import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@w3d/ui';
import { findComponentById } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { useControl } from '../useControl';
import { ControlMessage } from '../Basic';
import { advanceTimeline, timelineNodes, timelineTime, type TimelineNode } from './model';
import { useTimelinePlayback } from './playback';
import './style.css';

export function TimelineRenderer(props: ScreenRendererProps) {
    const { component, editing, dataState } = props, option = component.option, control = useControl(props), context = control.context, scope = useInsightScope(), group = String(option.timeScope || '');
    const sourceKey = JSON.stringify([option.dataMode, option.dataset, component.request, option.fieldMapping, option.totalNodes, option.pointDate, option.pointType, option.granularity, option.dateFormat]);
    const source = useMemo(() => { try { return { nodes: timelineNodes(component), error: '' }; } catch (reason) { return { nodes: [] as TimelineNode[], error: reason instanceof Error ? reason.message : '时间节点无效' }; } }, [sourceKey]);
    const { nodes } = source, times = nodes.map(node => timelineTime(node.value)), timeError = group && times.some(value => value === null) ? '时间联动需要有效的日期、带时区时间或毫秒值' : '';
    const status = dataState?.loading ? 'loading' : dataState?.error || source.error || timeError || !nodes.length ? 'unavailable' : 'ready', enabled = Boolean(!editing && context?.eventsEnabled);
    const requestedIndex = () => { const current = nodes.findIndex(node => node.value === String(option.currentValue)); return current >= 0 ? current : Math.max(0, Math.min(nodes.length - 1, Number(option.initialIndex || 1) - 1)); };
    const [index, setIndex] = useState(requestedIndex), [viewStart, setViewStart] = useState(0), claim = useRef(false), message = useInsightValue(scope.timeChannel(group));
    const playback = useTimelinePlayback(status, Boolean(option.autoPlay), Number(option.playInterval || 5), enabled, () => move(1, false));
    const nodesKey = JSON.stringify(nodes), visibleCount = Math.max(1, Math.floor(Number(option.nodesPerScreen || 5))), initialKey = String(option.initialIndex || 1);
    const choose = (next: number, event: boolean) => {
        setIndex(next); setViewStart(previous => Math.max(0, next < previous ? next : next >= previous + visibleCount ? next - visibleCount + 1 : previous));
        const node = nodes[next], patch = { currentIndex: next, currentValue: node?.value ?? '', currentLabel: node?.label ?? '', isPlaying: playback.playing };
        if (control.patch(patch, 'currentValue') && event) void control.emit({ type: 'timelineChange', source: 'timelineChange', value: node?.value ?? '', label: node?.label ?? '', index: next });
    };
    function move(direction: 1 | -1, manual = true) {
        if (status !== 'ready' || !control.canInteract) return;
        if (manual) { claim.current = true; playback.takeClock(); }
        const next = advanceTimeline(index, nodes.length, Number(option.step || 1), Boolean(option.loop), direction);
        if (next.stop) playback.stop(); if (next.index !== index) choose(next.index, true);
    }
    useEffect(() => {
        if (!playback.ownsClock) return;
        setIndex(requestedIndex());
    }, [initialKey]);
    useEffect(() => {
        if (!enabled) return;
        const external = scope.timeChannel(group).value;
        if (external && external.sourceId !== component.id && !external.sample) {
            claim.current = false;
            const next = status === 'ready' && external.mode === 'history' ? times.findIndex(value => value === external.cursor) : -1;
            playback.follow(external.playing && next >= 0); setIndex(next); setViewStart(Math.max(0, next - visibleCount + 1));
        } else if (!external && !playback.ownsClock) { playback.follow(false); setIndex(-1); }
    }, [scope, group, message, nodesKey, enabled, status]);
    useEffect(() => {
        if (!context || editing) return;
        const currentMessage = scope.timeChannel(group).value;
        if (enabled && playback.ownsClock && currentMessage && currentMessage.sourceId !== component.id && !currentMessage.sample && !claim.current) return;
        const next = status === 'ready' ? Math.max(playback.ownsClock ? 0 : -1, Math.min(index, nodes.length - 1)) : -1, node = nodes[next];
        if (next !== index && playback.ownsClock) setIndex(next);
        const patch = { currentIndex: next, currentValue: node?.value ?? '', currentLabel: node?.label ?? '', isPlaying: playback.playing }, current = findComponentById(context.scope.events.project(context.document), component.id);
        const changed = Object.entries(patch).some(([key, value]) => current?.option[key] !== value);
        if (changed) { control.patch(patch, 'currentValue'); if (enabled && playback.ownsClock && node && current?.option.currentValue !== node.value) void control.emit({ type: 'timelineChange', source: 'timelineChange', value: node.value, label: node.label, index: next }); }
        if (!enabled || !group || !playback.ownsClock) return;
        const channel = scope.timeChannel(group);
        if (currentMessage && currentMessage.sourceId !== component.id && !currentMessage.sample && !claim.current) return;
        if (!node || times[next] === null) { if (currentMessage?.sourceId === component.id) channel.value = null; return; }
        const valid = times.filter((value): value is number => value !== null), nextMessage = { sourceId: component.id, mode: 'history' as const, cursor: times[next], range: [Math.min(...valid), Math.max(...valid)] as [number, number], playing: playback.playing, timeZone: 'UTC' };
        if (JSON.stringify(currentMessage) !== JSON.stringify(nextMessage)) scope.publishTime(group, nextMessage);
    }, [context?.scope, index, playback.playing, playback.ownsClock, nodesKey, enabled, editing, group, status]);
    useEffect(() => {
        if (enabled && context) void context.scope.events.emit(component.id, 'playStateChange', { componentId: component.id, type: 'playStateChange', isPlaying: playback.playing, timestamp: Date.now() });
    }, [context?.scope, enabled, playback.playing]);
    useEffect(() => () => { const channel = scope.timeChannel(group); if (channel.value?.sourceId === component.id) channel.value = null; }, [scope, group, component.id]);
    useEffect(() => { const current = scope.timeChannel(group).value; if (!current || current.sourceId === component.id) { playback.takeClock(); if (index < 0) setIndex(0); } }, [scope, group]);
    useEffect(() => {
        const next = nodes.findIndex(node => node.value === String(option.currentValue));
        if (next >= 0) { setIndex(next); setViewStart(previous => next < previous || next >= previous + visibleCount ? Math.max(0, next - visibleCount + 1) : previous); }
    }, [option.currentValue, nodesKey]);
    const start = Math.max(0, Math.min(viewStart, nodes.length - visibleCount)), shown = nodes.slice(start, start + visibleCount), unavailable = status !== 'ready' || !control.canInteract;
    const style = { '--timeline-node': String(option.nodeColor || '#2e8ae5'), '--timeline-active': String(option.activeNodeColor || '#1473dc'), '--timeline-line': String(option.lineColor || '#2e8ae5'), fontSize: Number(option.fontSize || 14) } as CSSProperties;
    const statusMessage = dataState?.error || source.error || timeError || (status === 'loading' ? '正在加载时间节点…' : !nodes.length ? '暂无时间节点' : index < 0 ? message?.mode === 'live' ? '当前为实时模式' : '当前时间不在可用节点中' : '');
    return <div className="screen-timeline" style={style} data-placement={String(option.placement)} aria-label="时间轴" aria-busy={dataState?.loading || undefined} onPointerDown={event => { if (control.canInteract) event.stopPropagation(); }} onClick={event => { if (control.canInteract) event.stopPropagation(); }} onKeyDown={event => { if (control.canInteract) event.stopPropagation(); }}>
        {Boolean(option.showPlayButton) && <Button size="sm" variant="ghost" aria-label={playback.playing ? '暂停时间轴' : '播放时间轴'} aria-pressed={playback.playing} disabled={unavailable || !enabled} onClick={() => { claim.current = true; if (index < 0) choose(0, false); playback.toggle(); }}>{playback.playing ? 'Ⅱ' : '▶'}</Button>}
        {Boolean(option.showNavButtons) && <Button size="sm" variant="ghost" aria-label="上一个时间点" disabled={unavailable} onClick={() => move(-1)}>‹</Button>}
        <div className="screen-timeline-track"><div className="screen-timeline-line" />{shown.map((node, offset) => <button type="button" key={offset + start} className="screen-timeline-node" aria-label={node.label} aria-current={index === start + offset ? 'step' : undefined} data-aggregate={Boolean(option.aggregate && start + offset <= index)} disabled={unavailable}
            onClick={() => { claim.current = true; playback.takeClock(); choose(start + offset, true); }}><span className="screen-timeline-dot" /><span className="screen-timeline-label" style={{ transform: `rotate(${Number(option.labelRotate || 0)}deg)` }}>{node.label}</span></button>)}</div>
        {Boolean(option.showNavButtons) && <Button size="sm" variant="ghost" aria-label="下一个时间点" disabled={unavailable} onClick={() => move(1)}>›</Button>}
        <ControlMessage message={control.error || statusMessage} />
    </div>;
}
