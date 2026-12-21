import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { usePageControlContext } from '../../data/provider';
import { useMonitor } from '../useMonitor';
import { createMediaBudget } from '../../runtime/media/budget';
import { entityKey } from '../data';
import { bindSceneEntitySelections } from '../scene-adapter';
import { assignVideoSlot, cameraChannelRows, resolveVideoSlots, videoChannels, videoSelectionRow, videoSlotReference, wallLayouts, type VideoChannel, type VideoWallOption } from './model';
import { videoOptions } from './options';
import { useVideoCatalog, useVideoScene } from './scene';
import type { VideoWallCommand, VideoWallStatus } from './runtime';

function useWallOptions(props: ScreenRendererProps) {
    const context = usePageControlContext(), source = props.component.option;
    const [local, setLocal] = useState<{ source: DataRecord; patch: DataRecord } | null>(null);
    const option = (local?.source === source ? { ...source, ...local.patch } : source) as unknown as VideoWallOption, current = useRef(option);
    current.current = option;
    const change = (patch: DataRecord) => {
        if (Object.entries(patch).every(([key, value]) => JSON.stringify(current.current[key as keyof VideoWallOption]) === JSON.stringify(value))) return;
        current.current = { ...current.current, ...patch };
        if (context?.eventsEnabled) context.scope.events.updateOption(props.component.id, patch);
        else setLocal(previous => ({ source, patch: { ...(previous?.source === source ? previous.patch : {}), ...patch } }));
    };
    return { option, change };
}
export function useVideoWall(props: ScreenRendererProps) {
    const { option: authored, change } = useWallOptions(props), context = usePageControlContext();
    const view = useMemo(() => videoOptions(authored as unknown as DataRecord, props.component.request), [authored, props.component.request]);
    const model = useMonitor({ ...props, component: { ...props.component, option: view } }, { filterRows: true });
    const option = model.option as unknown as VideoWallOption;
    const scene = useVideoScene(option.sceneRef || ''), industrial = !context?.savedDataMode && option.sourceMode === 'industrial' && option.dataMode === 'bound';
    const catalog = useVideoCatalog(scene, industrial && model.eventsEnabled);
    const parsed = useMemo(() => {
        try { const channels = videoChannels(industrial ? cameraChannelRows(catalog.sources, option.fields) : model.rows, option, industrial); return { channels, slots: resolveVideoSlots(channels, option.slots || []), error: '' }; }
        catch (reason) { return { channels: [] as VideoChannel[], slots: [] as (VideoChannel | null)[], error: reason instanceof Error ? reason.message : '视频通道解析失败' }; }
    }, [industrial, catalog.sources, model.rows, option]);
    const { channels, slots } = parsed, count = wallLayouts.find(item => item.value === option.layout)?.count || 4;
    const configuredSlots = Array.isArray(option.slots) ? option.slots : [];
    const slotReference = (index: number) => videoSlotReference(configuredSlots[index], slots[index]?.ref ?? null);
    const assignSlot = (index: number, channel?: VideoChannel) => assignVideoSlot(slots.map((_, index) => slotReference(index)), index, channel?.ref ?? null);
    const sourceUnavailable = Boolean(props.dataState?.loading || props.dataState?.error || model.message || parsed.error || (industrial && catalog.message));
    const [localPreview, setLocalPreview] = useState(false), [paused, setPaused] = useState(false), [zoom, setZoom] = useState<string | null>(null), [requestMessage, setRequestMessage] = useState('');
    const configured = channels.find(item => item.key === entityKey(option.currentChannel)) || null, matches = channels.filter(item => model.selectedKeys.has(entityKey(item.row[option.fields.entity]) || ''));
    const hasSelection = model.selectedKeys.size > 0, retainCurrent = matches.some(item => item.key === configured?.key);
    const current = option.followSelection && hasSelection ? matches.length === 1 ? matches[0] : retainCurrent ? configured : null : configured;
    const selectionMessage = option.followSelection && hasSelection ? matches.length > 1 ? `所选实体关联 ${matches.length} 个视频，${retainCurrent ? '保留当前通道' : '请选择通道'}` : !matches.length ? '所选实体未关联视频通道' : '' : '';
    const ensureCurrent = (channel: VideoChannel) => slots.slice(0, count).some(item => item?.key === channel.key) ? {} : { slots: assignSlot(0, channel) };
    const currentKey = current?.key, slotKey = JSON.stringify(slots.map(item => item?.key)), identity = JSON.stringify(channels.map(item => item.key));
    const placement = useRef<{ componentId: string; scope: object | undefined; currentKey: string | undefined; count: number } | null>(null);
    useEffect(() => {
        if (sourceUnavailable) return;
        let alive = true;
        queueMicrotask(() => {
            if (!alive) return;
            const previous = placement.current, scope = context?.scope;
            const ensureVisible = !previous || previous.componentId !== props.component.id || previous.scope !== scope || previous.currentKey !== currentKey || previous.count !== count;
            placement.current = { componentId: props.component.id, scope, currentKey, count };
            if (!current) return;
            const preferLinkedChannel = option.followSelection && hasSelection && entityKey(option.currentChannel) !== currentKey;
            change({ ...(preferLinkedChannel ? { currentChannel: current.ref } : {}), ...(ensureVisible ? ensureCurrent(current) : {}) });
        });
        return () => { alive = false; };
    }, [props.component.id, context?.scope, currentKey, count, slotKey, identity, option.followSelection, option.currentChannel, hasSelection, sourceUnavailable]);
    const zoomCurrent = useRef(currentKey);
    useLayoutEffect(() => {
        if (sourceUnavailable) return;
        const changed = zoomCurrent.current !== currentKey;
        zoomCurrent.current = currentKey;
        setZoom(previous => {
            if (!previous) return previous;
            if (changed) return currentKey ?? null;
            return slots.some(item => item?.key === previous) ? previous : null;
        });
    }, [currentKey, slotKey, sourceUnavailable]);
    useEffect(() => { setZoom(null); }, [option.layout]);
    const sourceMessage = industrial ? !model.eventsEnabled ? '当前为只读审核，工业来源已暂停' : catalog.message : model.message;
    const hasReservedSlots = configuredSlots.slice(0, count).some(ref => entityKey(ref) !== null);
    const message = sourceMessage || parsed.error || (!channels.length && !hasReservedSlots ? '暂无视频通道' : '');
    const mediaEnabled = model.eventsEnabled || context?.savedDataMode === true;
    const active = mediaEnabled && !props.dataState?.error && (!props.dataState?.loading || model.rows.length > 0) && !paused && (!props.editing || option.editorAutoPlay || localPreview);
    const zoomIndex = zoom ? slots.findIndex(item => item?.key === zoom) : -1;
    const tile = (channel: VideoChannel | null, index: number) => ({ index, channel, unavailable: !channel && slotReference(index) !== null });
    const tiles = zoom ? zoomIndex < 0 ? [] : [tile(slots[zoomIndex], zoomIndex)] : slots.slice(0, count).map(tile);
    const allowed = active && !message ? tiles.map(item => item.channel).filter((item): item is VideoChannel => Boolean(item && !item.problem && (item.media.url || item.media.protocol === 'simulation'))).sort((a, b) => Number(b.key === current?.key) - Number(a.key === current?.key)).slice(0, Math.max(1, Math.min(9, option.maxConcurrent))).map(item => item.key) : [];
    const connected = new Set(allowed), budget = useMemo(createMediaBudget, []), budgetKey = JSON.stringify(allowed);
    useLayoutEffect(() => { budget.update(new Set(allowed)); }, [budget, budgetKey]);
    useEffect(() => () => budget.update(new Set()), [budget]);
    const choose = (channel: VideoChannel) => {
        if (!model.interactive) return;
        change({ currentChannel: channel.ref, ...ensureCurrent(channel) }); setRequestMessage('');
        if (model.eventsEnabled) model.select([videoSelectionRow(channel.row, option.fields)], channel.name, channel.ref);
    };
    const assign = (index: number, key: string) => {
        if (!model.interactive || !Number.isInteger(index) || index < 0 || index >= count) return;
        const item = channels.find(item => item.key === key), previous = entityKey(slotReference(index));
        if (key && !item) return;
        const clearedCurrent = !item && previous !== null && previous === entityKey(option.currentChannel);
        if (!item && previous === zoom) setZoom(null);
        const patch: DataRecord = { slots: assignSlot(index, item) };
        if (item) patch.currentChannel = item.ref;
        else if (clearedCurrent) patch.currentChannel = null;
        change(patch);
        if (item) { setRequestMessage(''); if (model.eventsEnabled) model.select([videoSelectionRow(item.row, option.fields)], item.name, item.ref); }
        else if (clearedCurrent && model.eventsEnabled && model.ownsDirectSelection) model.select([], '');
    };
    const receive = (featureRef: string, entityRef: string | null) => {
        if (!model.eventsEnabled || !option.linkScene || option.dataMode !== 'bound' || !active || !model.interactive || entityRef === null) return false;
        const matches = channels.filter(item => item.row[option.fields.sceneFeature] === featureRef && item.row[option.fields.sceneEntity] !== null && item.row[option.fields.sceneEntity] !== undefined && String(item.row[option.fields.sceneEntity]) === entityRef);
        const entities = new Set(matches.map(item => entityKey(item.row[option.fields.entity])));
        if (!matches.some(item => !item.problem && (item.media.url || item.media.protocol === 'simulation')) || entities.size !== 1 || entities.has(null)) return false;
        const selected = matches.length === 1 ? matches[0] : matches.find(item => item.key === current?.key);
        if (selected) choose(selected); else setRequestMessage(`所选摄像头关联 ${matches.length} 个通道，请选择视频`);
        return true;
    };
    const receiver = useRef(receive); useLayoutEffect(() => { receiver.current = receive; });
    useEffect(() => {
        if (!model.eventsEnabled || !option.linkScene || option.dataMode !== 'bound' || !active || !model.interactive || !scene.runtime) return;
        const binding = bindSceneEntitySelections(scene.runtime.getScene, event => receiver.current(event.featureRef, event.entityRef));
        const timer = setInterval(binding.sync, 1000); return () => { clearInterval(timer); binding.dispose(); };
    }, [scene.runtime, option.linkScene, option.dataMode, active, model.interactive, model.eventsEnabled]);
    useEffect(() => {
        const request = (event: Event) => { const input = (event as CustomEvent<{ componentId: string; featureRef: string; entityRef: string }>).detail; if (!event.defaultPrevented && input?.componentId === scene.target?.id && receiver.current(input.featureRef, input.entityRef)) event.preventDefault(); };
        window.addEventListener('glrich:w3d-camera-video-request', request); return () => window.removeEventListener('glrich:w3d-camera-video-request', request);
    }, [scene.target?.id]);
    const execute = (command: VideoWallCommand): VideoWallStatus => {
        if (!industrial || catalog.message || !scene.runtime) throw Error('视频墙需绑定当前工业摄像头来源');
        if (command.action === 'inspect') return { count, slots: slots.map(item => item?.ref ?? null), currentChannel: option.currentChannel };
        if (!model.interactive || !model.eventsEnabled) throw Error('当前视频墙不接受运行写入');
        const refs = command.action === 'assign' ? [command.cameraRef] : command.cameraRefs;
        const requested = refs.map(ref => channels.find(item => String(item.ref) === ref));
        if (!refs.length || requested.some(item => !item)) throw Error('摄像头引用不在当前权威目录中');
        if (new Set(refs).size !== refs.length) throw Error('轮巡画面不能重复分配同一来源');
        let next: (VideoChannel['ref'] | null)[];
        if (command.action === 'assign') {
            if (!Number.isInteger(command.slot) || command.slot < 0 || command.slot >= count) throw Error('视频墙槽位超出当前布局');
            next = assignSlot(command.slot, requested[0]);
        } else next = Array.from({ length: 9 }, (_, index) => index < count ? refs[index] || null : null);
        change({ slots: next, currentChannel: refs[0] }); setZoom(null); setPaused(false); setLocalPreview(true);
        return { count, slots: resolveVideoSlots(channels, next).map(item => item?.ref ?? null), currentChannel: refs[0] };
    };
    const command = useRef(execute); useLayoutEffect(() => { command.current = execute; });
    useEffect(() => context?.scope.videoWalls.register(props.component.id, scene.target?.id || '', input => command.current(input)), [context?.scope, props.component.id, scene.target?.id]);
    return { ...model, option, channels, count, current, tiles, connected, budget, message, selectionMessage: requestMessage || selectionMessage, active, mediaEnabled, localPreview, setLocalPreview, paused, setPaused, zoom, setZoom, assign, choose, change, catalog };
}
