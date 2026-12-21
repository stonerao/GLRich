import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { record, walkComponents, type DataRecord } from '@w3d/screen-core';
import { nearbyCameraSelection } from '@w3d/industrial';
import { fetchIndustrialTasks, type IndustrialEntity } from '../../../../api/industrial';
import { readToken } from '../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { bindSceneEntitySelections } from '../scene-adapter';
import type { VideoWallCommand, VideoWallStatus } from '../video/runtime';
import type { ScreenRendererProps } from '../../types';
import { useCameraCatalog } from './useCatalog';
import { useCameraFavorites } from './useFavorites';
import { executeCameraBrowser } from './runtime';
import { playable, type CameraBrowserOption, type CameraSource } from './model';

const emptySources: CameraSource[] = [];
const noSubscribe = () => () => {}, zero = () => 0;
export function useCameraBrowser({ component, editing, interacting }: ScreenRendererProps) {
    const context = usePageControlContext(), scope = useInsightScope(), events = useComponentEvent(component), visible = usePageVisibility();
    const sourceOption = component.option, [local, setLocal] = useState<{ source: DataRecord; patch: DataRecord } | null>(null);
    const option = (local?.source === sourceOption ? { ...sourceOption, ...local.patch } : sourceOption) as unknown as CameraBrowserOption, optionRef = useRef(option); optionRef.current = option;
    const change = (patch: DataRecord) => {
        if (Object.entries(patch).every(([key, value]) => JSON.stringify(record(optionRef.current)[key]) === JSON.stringify(value))) return;
        optionRef.current = { ...optionRef.current, ...patch };
        if (context?.eventsEnabled) context.scope.events.updateOption(component.id, patch);
        else setLocal(previous => ({ source: sourceOption, patch: { ...(previous?.source === sourceOption ? previous.patch : {}), ...patch } }));
    };
    const bound = option.dataMode === 'bound', enabled = bound && events.enabled;
    const catalog = useCameraCatalog(option.sceneRef || '', enabled), sceneId = catalog.target?.id || '';
    useSyncExternalStore(context?.scope.nativeWorkspace.subscribe || noSubscribe, context?.scope.nativeWorkspace.getSnapshot || zero, zero);
    const interactive = !editing || Boolean(interacting) || Boolean(context?.scope.nativeWorkspace.requested(component.id, sceneId)), active = enabled && interactive;
    const wallComponents = context ? [...walkComponents(context.scope.events.project(context.document).componentList)].filter(item => (item.key || item.chartConfig?.key) === 'VideoWall') : [];
    const walls = option.wallRef?.trim() ? wallComponents.filter(item => item.id === option.wallRef || item.chartConfig?.title === option.wallRef) : wallComponents, wall = walls.length === 1 ? walls[0] : null, wallId = wall?.id || '';
    const snapshot = catalog.snapshot, points = snapshot?.sources || emptySources, objects = snapshot?.objects || [], ready = active && visible && Boolean(snapshot) && !catalog.refreshing;
    const [keyword, setKeyword] = useState(''), [area, setArea] = useState(''), [source, setSource] = useState(''), [status, setStatus] = useState(''), [page, setPage] = useState(0), [activeSlot, setActiveSlot] = useState(0);
    const [error, setError] = useState(''), [entityError, setEntityError] = useState(''), [notice, setNotice] = useState(''), [selectedObject, setSelectedObject] = useState(''), [entities, setEntities] = useState<IndustrialEntity[]>([]), [patrol, setPatrol] = useState(false);
    const [entryBusy, setEntryBusy] = useState(false), entryPending = useRef(false);
    const tour = useRef({ running: false, owner: '', offset: 0 }), manualRef = useRef(''), generation = useRef(0), [wallState, setWallState] = useState<{ wallId: string; sceneId: string; status: VideoWallStatus } | null>(null);
    const wallStatus = wallState?.wallId === wallId && wallState.sceneId === sceneId ? wallState.status : null;
    const storageKey = JSON.stringify(['industrial-camera-favorites', snapshot?.context.businessProjectId || sceneId, snapshot?.configVersion]), favorites = useCameraFavorites(storageKey, enabled && Boolean(snapshot));
    const selected = points.find(point => point.ref === option.currentCamera) || null, associatedObjects = (point: CameraSource) => objects.filter(object => point.associatedObjectRefs.includes(object.id));
    const actor = readToken();
    const hostKey = (value: NonNullable<typeof snapshot>['context'] | undefined) => JSON.stringify([value?.phase, value?.mode, value?.canWriteBusiness, value?.businessProjectId, value?.sessionId, value?.version, value?.sessionState?.generation, value?.sessionState?.configVersion]);
    const entryIdentity = JSON.stringify([sceneId, option.interactionScope, actor, hostKey(snapshot?.context), selected?.ref]);
    const entryState = useRef({ entryIdentity, active: ready, host: catalog.host }); entryState.current = { entryIdentity, active: ready, host: catalog.host };
    const references = objects.filter(item => [item.id, item.entityId].includes(option.nearbyEntityRef || selectedObject)), nearbyObject = references.length === 1 ? references[0] : null;
    const nearby = nearbyObject ? nearbyCameraSelection(nearbyObject, points, option.currentCamera || '', manualRef.current) : null;
    const candidates = option.mode === 'nearby' ? nearby?.rows.map(item => item.point) || [] : option.mode === 'favorites' ? points.filter(point => favorites.refs.includes(point.ref)) : points;
    const filtered = candidates.filter(point => (!area || point.area === area) && (!source || point.source === source) &&
        (!status || (status === 'planned' ? point.source === 'planned' : status === 'alarm' ? point.configuredStatus === 'alarm' || Boolean(point.alarms?.length) || associatedObjects(point).some(object => object.issue) : point.connection === status)) &&
        `${point.name} ${point.deviceCode} ${point.area}`.toLowerCase().includes(keyword.trim().toLowerCase())).sort((a, b) => Number(playable(b)) - Number(playable(a)));
    const pageSize = Math.max(1, Math.floor(option.pageSize || 12)), pageCount = Math.max(1, Math.ceil(filtered.length / pageSize)), currentPage = Math.min(page, pageCount - 1), rows = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
    const reset = () => { setKeyword(''); setArea(''); setSource(''); setStatus(''); setPage(0); };
    const emit = (trigger: string, payload: DataRecord) => { if (!editing && events.enabled) void events.emit(trigger, { ...payload, componentId: component.id }); };
    const requestWall = (command: VideoWallCommand) => {
        if (!context || !wallId || !sceneId) throw Error(walls.length > 1 || !option.wallRef && wallComponents.length > 1 ? '存在多个视频墙，请明确绑定目标' : '已选摄像头，请配置目标视频墙');
        const result = context.scope.videoWalls.request(wallId, sceneId, command); setWallState({ wallId, sceneId, status: result }); return result;
    };
    const stopPatrol = (notify = true) => {
        const running = tour.current.running; tour.current = { running: false, owner: '', offset: 0 }; setPatrol(false);
        if (running && notify) emit('patrolChange', { running: false, cameraRefs: [] });
    };
    const publish = (point: CameraSource, notify: boolean) => {
        scope.publish(option.interactionScope, { sourceId: component.id, ownerId: component.id, selection: { kind: 'rows', label: point.name, rows: [{ entity: point.ref, cameraRef: point.ref }], entityValues: [point.ref] } });
        if (notify) emit('cameraSelect', { value: point.ref, source: point.source, data: { name: point.name, area: point.area } });
    };
    const select = (point: CameraSource, play = true, manual = true) => {
        if (!ready || !points.some(item => item.ref === point.ref)) return;
        if (manual) { stopPatrol(); manualRef.current = point.ref; }
        change({ currentCamera: point.ref }); setError(''); setNotice('');
        publish(point, true);
        if (play) try { requestWall({ action: 'assign', cameraRef: point.ref, slot: activeSlot }); }
        catch (reason) { const message = reason instanceof Error ? reason.message : '画面选择失败'; if (!wallId) setNotice(message); else setError(message); return message; }
    };
    const rotate = (force = false) => {
        if ((!tour.current.running && !force) || !ready) return false;
        try {
            const playablePoints = filtered.filter(playable); if (!playablePoints.length) throw Error('轮巡需要明确视频墙与可播放来源');
            const inspected = requestWall({ action: 'inspect' }), count = Math.min(inspected.count, playablePoints.length), refs = Array.from({ length: count }, (_, index) => playablePoints[(tour.current.offset + index) % playablePoints.length].ref);
            requestWall({ action: 'replace', cameraRefs: refs }); tour.current.offset = (tour.current.offset + count) % playablePoints.length;
            change({ currentCamera: refs[0] }); publish(playablePoints.find(point => point.ref === refs[0])!, false);
            emit('patrolChange', { running: true, cameraRefs: refs }); setError(''); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '轮巡失败'); stopPatrol(); return false; }
    };
    const setTour = (running: boolean, owner = '') => {
        if (!running) { stopPatrol(); return; }
        if (tour.current.running && tour.current.owner && tour.current.owner !== owner) throw Error('轮巡由其他操作持有，请先停止');
        if (!ready) throw Error('当前摄像头目录不接受运行操作');
        tour.current = { running: true, owner, offset: 0 }; setPatrol(true); change({ mode: 'patrol' });
        if (!rotate()) throw Error('轮巡尚未就绪');
    };
    const available = (entityRef: string, action: 'task.create' | 'observation.create') => {
        const matches = entities.filter(item => item.origin === 'operations' && [item.ref, item.entityId].includes(entityRef));
        return ready && !entryBusy && !entryPending.current && snapshot?.context.canWriteBusiness === true && readToken() === actor && hostKey(catalog.host?.getStatus()) === hostKey(snapshot.context) && matches.length === 1 && matches[0].availableActions.includes(action);
    };
    const entry = async (entityRef: string, actionRef: 'task.create' | 'observation.create') => {
        const entity = entities.find(item => item.origin === 'operations' && [item.ref, item.entityId].includes(entityRef)); if (!entity || !available(entityRef, actionRef) || !context) return;
        const run = generation.current, cameraRef = selected?.ref;
        entryPending.current = true; setEntryBusy(true); setNotice('正在打开业务填写入口…');
        let accepted = false, message: string;
        try {
            accepted = await context.scope.industrialEntries.requestAsync({ sceneId, interactionScope: option.interactionScope, actionRef, entityRef: entity.ref, origin: 'operations', ...(selected?.source === 'demo' ? { cameraRef: selected.ref } : {}) });
            message = accepted ? '已送入业务面板，请填写所需信息后提交' : '请配置同组唯一可用的任务工作台或异常与巡视面板';
        } catch (reason) { message = reason instanceof Error ? reason.message : '业务填写入口打开失败'; }
        if (run !== generation.current) return;
        entryPending.current = false; setEntryBusy(false);
        const current = entryState.current;
        if (current.entryIdentity !== entryIdentity || !current.active || readToken() !== actor || hostKey(current.host?.getStatus()) !== hostKey(snapshot?.context)) return;
        setNotice(message);
        emit('businessEntry', { actionRef, entityRef: entity.ref, cameraRef, accepted });
    };
    const focus = async (point: CameraSource) => {
        if (!ready || !catalog.runtime || !catalog.host || !point.featureRef) return;
        const run = generation.current;
        try { await executeCameraBrowser(catalog.runtime.getScene(), catalog.host.getStatus(), { action: 'focus', cameraRef: point.ref, featureRef: point.featureRef }); if (run === generation.current) setError(''); }
        catch (reason) { if (run === generation.current) setError(reason instanceof Error ? reason.message : '定位失败'); }
    };
    const favorite = (point: CameraSource, wanted?: boolean) => { if (ready) try { favorites.toggle(point.ref, wanted); } catch (reason) { setError(reason instanceof Error ? reason.message : '收藏失败'); } };
    const changePage = (step: number) => {
        if (!ready) return;
        const next = Math.max(0, Math.min(pageCount - 1, currentPage + step)); setPage(next);
        if (wallStatus) {
            const targets = filtered.slice(next * pageSize, (next + 1) * pageSize).slice(0, wallStatus.count);
            if (targets.length) try {
                requestWall({ action: 'replace', cameraRefs: targets.map(point => point.ref) });
                change({ currentCamera: targets[0].ref }); publish(targets[0], false);
            } catch (reason) { setError(reason instanceof Error ? reason.message : '分页画面更新失败'); }
        }
    };
    const selection = useInsightValue(scope.channel(option.interactionScope));
    useEffect(() => { const values = selection?.selection?.entityValues; if (values?.length !== 1) return; const matches = objects.filter(item => [item.id, item.entityId].includes(String(values[0]))); if (matches.length === 1) setSelectedObject(matches[0].id); }, [selection, objects]);
    useEffect(() => { setPage(0); tour.current.offset = 0; }, [keyword, area, source, status]);
    useEffect(() => { setPage(0); if (option.mode !== 'patrol') stopPatrol(); }, [option.mode]);
    useEffect(() => { setPage(previous => Math.min(previous, pageCount - 1)); }, [pageCount]);
    useEffect(() => { if (wallStatus) setActiveSlot(previous => Math.min(previous, wallStatus.count - 1)); }, [wallStatus]);
    useEffect(() => { if (!enabled || !snapshot) { setWallState(null); return; } try { requestWall({ action: 'inspect' }); } catch { setWallState(null); } }, [snapshot, context?.scope, wallId, sceneId, enabled]);
    useEffect(() => {
        const abort = new AbortController(); setEntities([]); setEntityError('');
        if (enabled && snapshot?.context.phase === 'ready' && snapshot.context.mode === 'remote' && snapshot.context.canWriteBusiness && snapshot.context.businessProjectId && snapshot.context.sessionId)
            void fetchIndustrialTasks(snapshot.context.businessProjectId, snapshot.context.sessionId, abort.signal).then(result => {
                if (abort.signal.aborted || readToken() !== actor || hostKey(catalog.host?.getStatus()) !== hostKey(snapshot.context)) return;
                const expected = snapshot.context, actual = result.session;
                if (actual.id !== expected.sessionId || actual.businessProjectId !== expected.businessProjectId || actual.version !== expected.version || actual.state.generation !== expected.sessionState?.generation || actual.state.configVersion !== expected.sessionState?.configVersion) throw Error('业务会话版本尚未同步');
                setEntities(result.entities);
            }).catch(reason => { if (!abort.signal.aborted && readToken() === actor && hostKey(catalog.host?.getStatus()) === hostKey(snapshot.context)) setEntityError(reason instanceof Error ? reason.message : '业务对象读取失败'); });
        return () => abort.abort();
    }, [enabled, snapshot, catalog.host, actor]);
    const previousObject = useRef(nearbyObject?.id);
    useEffect(() => { if (ready && previousObject.current !== nearbyObject?.id) { previousObject.current = nearbyObject?.id; manualRef.current = ''; if (option.mode === 'nearby') change({ currentCamera: '' }); } }, [nearbyObject?.id, ready, option.mode]);
    const nearbyRef = nearby?.selectedRef || '';
    useEffect(() => {
        if (!ready || option.mode !== 'nearby') return;
        manualRef.current = nearby?.manualRef || '';
        if (nearbyRef === option.currentCamera) return;
        const point = points.find(item => item.ref === nearbyRef); if (point) select(point, true, false); else change({ currentCamera: null });
    }, [snapshot, nearbyRef, nearbyObject?.id, option.mode, ready, option.currentCamera]);
    const receiver = useRef<(ref: string | null) => void>(() => {}); useLayoutEffect(() => { receiver.current = ref => { const point = points.find(item => item.ref === ref); if (point) select(point, false); else { setSelectedObject(ref || ''); manualRef.current = ''; } }; });
    useEffect(() => {
        if (!ready || !catalog.runtime) return;
        const binding = bindSceneEntitySelections(catalog.runtime.getScene, event => receiver.current(event.entityRef)), timer = setInterval(binding.sync, 1000);
        return () => { clearInterval(timer); binding.dispose(); };
    }, [ready, catalog.runtime]);
    useEffect(() => { generation.current++; tour.current = { running: false, owner: '', offset: 0 }; entryPending.current = false; setEntryBusy(false); setPatrol(false); setActiveSlot(0); return () => { generation.current++; tour.current.running = false; entryPending.current = false; }; }, [sceneId, wallId, active, catalog.runtime, catalog.host]);
    useEffect(() => () => { const channel = scope.channel(option.interactionScope); if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null; }, [scope, option.interactionScope, component.id]);
    useControlClock(Boolean(patrol && ready), Math.max(1, option.tourIntervalSeconds ?? 15) * 1000, () => { rotate(); });
    const commands = useRef({}); const execute = async (action: string, params: Record<string, any>, control: { owner: string; signal: AbortSignal }) => {
        control.signal.throwIfAborted();
        if (action === 'close') { stopPatrol(); return getState(); }
        if (!ready || !snapshot) throw Error('摄像头目录尚未就绪');
        if (action === 'select' || action === 'favorite') {
            const point = points.find(point => point.ref === params.ref); if (!point) throw Error('摄像头不属于当前目录');
            if (action === 'select') { if (params.play !== false) requestWall({ action: 'inspect' }); const failed = select(point, params.play !== false); if (failed) throw Error(failed); }
            else { if (typeof params.enabled !== 'boolean') throw Error('收藏状态必须为布尔值'); favorites.toggle(point.ref, params.enabled); }
        } else if (action === 'showRelated') {
            if (!Array.isArray(params.refs) || !params.refs.length || params.refs.some(ref => !points.some(point => point.ref === ref && playable(point)))) throw Error('关联画面包含未知或不可播放来源');
            const refs = [...new Set<string>(params.refs)], inspected = requestWall({ action: 'inspect' }); stopPatrol(); requestWall({ action: 'replace', cameraRefs: refs.slice(0, inspected.count) }); select(points.find(point => point.ref === refs[0])!, false);
        } else if (action === 'filters') {
            if (params.keyword !== undefined) { if (typeof params.keyword !== 'string') throw Error('搜索词必须为文本'); setKeyword(params.keyword); }
            if (params.area !== undefined) { if (typeof params.area !== 'string') throw Error('区域必须为文本'); setArea(params.area); }
            if (params.mode !== undefined) { if (!['all', 'nearby', 'favorites', 'patrol'].includes(params.mode)) throw Error('未知摄像头浏览模式'); change({ mode: params.mode }); }
        } else if (action === 'tour') {
            if (typeof params.enabled !== 'boolean') throw Error('轮巡状态必须为布尔值');
            if (params.intervalSeconds !== undefined) { if (!Number.isFinite(params.intervalSeconds) || params.intervalSeconds < 1 || params.intervalSeconds > 3600) throw Error('轮巡间隔必须为1至3600秒'); change({ tourIntervalSeconds: params.intervalSeconds }); }
            setTour(params.enabled, control.owner);
        } else if (action === 'stepTour') { if (!rotate(true)) throw Error('摄像头轮巡无法切换'); }
        else throw Error('摄像头目录不支持此控制动作');
        control.signal.throwIfAborted(); return getState();
    };
    const getState = () => ({ ready, selectedRef: ready ? optionRef.current.currentCamera || '' : '', touring: tour.current.running, owner: tour.current.owner, error: error || entityError || favorites.error, points: ready ? points : [] });
    useLayoutEffect(() => { commands.current = { execute, getState }; });
    useEffect(() => {
        if (!context || !sceneId) return;
        return context.scope.nativeWorkspace.register({ componentId: component.id, sceneRef: sceneId, getState: () => (commands.current as { getState: typeof getState }).getState(), execute: (action, params, control) => (commands.current as { execute: typeof execute }).execute(action, params, control), releaseOwner: owner => { if (tour.current.owner === owner) { tour.current.running = false; tour.current.owner = ''; setPatrol(false); } } });
    }, [context?.scope, component.id, sceneId]);
    return { option, change, catalog, keyword, setKeyword, area, setArea, source, setSource, status, setStatus, page: currentPage, pageCount, activeSlot, setActiveSlot, favorites: favorites.refs, storageError: favorites.error, error: error || entityError, notice, patrol, wallStatus, nearbyObject, points, filtered, rows, selected, associations: selected ? associatedObjects(selected) : [], areas: [...new Set(points.map(point => point.area).filter(Boolean))].sort(), interactive, active: ready, reset, changePage, select, focus, favorite, available, entry, togglePatrol: () => { try { setTour(!tour.current.running); } catch (reason) { setError(reason instanceof Error ? reason.message : '轮巡失败'); } } };
}
