import { useEffect, useMemo, useRef, useState } from 'react';
import { readToken } from '../../../api/client';
import { useComponentEvent, usePageControlContext } from '../data/provider';
import { useMonitor } from '../monitor/useMonitor';
import { entityKey } from '../monitor/data';
import { useRuntimeOutputs } from '../runtime/useOutputs';
import { useSceneControl } from '../w3d/controls/ui/useSceneControl';
import type { ScreenRendererProps } from '../types';
import { evaluateFence, fenceDefinitions, resolveFenceSelection, type FenceDefinition, type FenceEvent, type FenceEventType, type GeofenceOption } from './model';

export function useGeofence(props: ScreenRendererProps) {
    const monitor = useMonitor(props), option = monitor.option as unknown as GeofenceOption, context = usePageControlContext(), events = useComponentEvent(props.component), interactive = monitor.interactive && events.enabled && !props.previewing;
    const parsed = useMemo(() => { try { return { fences: fenceDefinitions(monitor.rows, option), error: '' }; } catch (reason) { return { fences: [] as FenceDefinition[], error: reason instanceof Error ? reason.message : '围栏数据无效' }; } }, [monitor.rows, option.fields, option.eventSource]);
    const fences = parsed.fences, reference = resolveFenceSelection(fences, option.currentFence), current = fences.find(item => item.key === entityKey(reference)) || null;
    const sourceUnavailable = Boolean(props.dataState?.loading || props.dataState?.error || monitor.message || parsed.error);
    const time = monitor.time && Boolean(monitor.time.sample) === (option.dataMode === 'sample') ? monitor.time : null;
    const result = useMemo(() => current ? evaluateFence(current, option.eventSource, time?.mode === 'history' && time.cursor !== null ? time.cursor : current.asOf) : null, [current, option.eventSource, time?.mode, time?.cursor]);
    const [search, setSearch] = useState(''), [eventType, setEventType] = useState<FenceEventType | ''>(''), [selectedOnly, setSelectedOnly] = useState(false), [page, setPage] = useState(1), [error, setError] = useState('');
    const [selection, setSelection] = useState(() => ({ fence: current?.key || '', id: option.currentEvent || '' }));
    const selectedEvent = selection.fence === current?.key ? result?.events.find(item => item.id === selection.id) || null : null, currentEvent = selectedEvent?.id || '';
    useEffect(() => { if (selection.id && !selectedEvent) setSelection({ fence: current?.key || '', id: '' }); }, [selection.id, selectedEvent?.id, current?.key]);
    const output = useMemo(() => ({ currentEvent }), [currentEvent]), writeOutput = useRuntimeOutputs(props.component.id, output, !props.previewing);
    useEffect(() => { if (!context || props.previewing || !events.enabled || sourceUnavailable || Object.is(option.currentFence, reference)) return; let live = true; queueMicrotask(() => { if (live) context.scope.events.updateOption(props.component.id, { currentFence: reference }); }); return () => { live = false; }; }, [context?.scope, props.component.id, reference, option.currentFence, events.enabled, props.previewing, sourceUnavailable]);
    const filtered = (result?.events || []).filter(event => {
        const range = time?.mode === 'history' ? time.range : null;
        return (!range || event.at >= range[0] && event.at <= range[1]) && (!eventType || event.type === eventType) && (!selectedOnly || monitor.selectedKeys.has(event.key)) && (!search.trim() || `${event.name} ${String(event.entity)}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
    });
    const size = Math.max(10, Math.min(100, Math.trunc(option.pageSize) || 30)), pages = Math.max(1, Math.ceil(filtered.length / size)), currentPage = Math.min(page, pages);
    useEffect(() => { setPage(1); }, [search, eventType, selectedOnly, current?.key]);
    const commandIdentity = JSON.stringify([current?.key, current?.sceneFeature, currentEvent, selectedEvent?.sceneEntity, selectedEvent?.sceneFeature]), scene = useSceneControl({ ...props, component: { ...props.component, option: { ...props.component.option, dataMode: props.previewing ? 'pending' : option.dataMode } } }, false, commandIdentity);
    const actor = readToken(), latest = useRef({ key: commandIdentity, scope: context?.scope, actor, active: true });
    useEffect(() => { latest.current = { key: commandIdentity, scope: context?.scope, actor, active: true }; setError(''); return () => { latest.current.active = false; }; }, [commandIdentity, context?.scope, actor, option.sceneRef, option.dataMode]);
    const selectFence = (key: string) => {
        if (!interactive || !context) return;
        const fence = fences.find(item => item.key === key); if (!fence) return;
        context.scope.events.updateOption(props.component.id, { currentFence: fence.ref }); setSelection({ fence: fence.key, id: '' }); writeOutput({ currentEvent: '' }); setError('');
        void events.emit('fenceChange', { value: fence.ref, name: fence.name, componentId: props.component.id });
    };
    const selectEvent = (event: FenceEvent) => {
        if (!interactive || !current) return;
        setSelection({ fence: current.key, id: event.id }); writeOutput({ currentEvent: event.id });
        monitor.select([{ [option.fields.entity]: event.entity, [option.fields.name]: event.name, [option.fields.time]: event.at }], event.name, event.entity);
    };
    const locate = async (event?: FenceEvent | null) => {
        if (!interactive || !current || option.dataMode !== 'bound' || scene.busy) return;
        const lease = latest.current, valid = () => latest.current.active && latest.current.scope === lease.scope && latest.current.key === lease.key && readToken() === lease.actor;
        try {
            if (event) {
                const sources = scene.snapshot?.entitySources || [], matches = event.sceneFeature ? sources.filter(item => [item.ref, item.name].includes(event.sceneFeature)) : sources;
                if (!event.sceneEntity || matches.length !== 1) throw Error('事件需要唯一的场景实体映射，多目标不能自动选择');
                const success = await scene.execute({ type: 'entity', ref: matches[0].ref, entityRef: event.sceneEntity, focus: true }); if (valid() && !success) setError('事件实体定位失败，请检查映射');
            } else { if (!current.sceneFeature) throw Error('此围栏尚未映射到已有三维区域组件'); const success = await scene.execute({ type: 'focus', ref: current.sceneFeature }); if (valid() && !success) setError('围栏定位失败，请检查映射'); }
        } catch (reason) { if (valid()) setError(reason instanceof Error ? reason.message : '场景定位失败'); }
    };
    return { ...monitor, option, interactive, fences, current, result, currentEvent, selectedEvent, events: filtered, visibleEvents: filtered.slice((currentPage - 1) * size, currentPage * size), page: currentPage, pages, setPage, search, setSearch, eventType, setEventType, selectedOnly, setSelectedOnly, scene, error, busy: scene.busy, selectFence, selectEvent, locate,
        message: monitor.message || parsed.error || (!fences.length ? '暂无围栏，请配置区域与规则' : !current ? '所选围栏不存在' : '') };
}
