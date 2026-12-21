import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@w3d/ui';
import { recordIdentities, walkComponents } from '@w3d/screen-core';
import { usePageControlContext } from '../data/provider';
import { useInsightValue } from '../charts/analysis/scope';
import { useEmbeddedScenes } from '../w3d/scope';
import { useControlClock, usePageVisibility } from '../controls/clock';
import { bindSceneEntitySelections, sceneEntities, sceneEntitySources, sceneFeatureRef, selectSceneEntity, type SceneEntitySource, type SceneEntitySelection } from './scene-adapter';
import { resolveBusinessEntity, resolveEntityLocation } from './entity-location';
import type { useMonitor } from './useMonitor';

const noSubscribe = () => () => {}, zero = () => 0;
export function SceneLocate({ model }: { model: ReturnType<typeof useMonitor> }) {
    const embedded = useEmbeddedScenes(), data = usePageControlContext(), { option, selection } = model, visible = usePageVisibility();
    const [sources, setSources] = useState<SceneEntitySource[]>([]), [sceneReady, setSceneReady] = useState(false), [error, setError] = useState(''), [mappingError, setMappingError] = useState(''), [busy, setBusy] = useState(false);
    const generation = useRef(0), locateRequest = useRef<AbortController | null>(null), active = useRef<SceneEntitySelection | null>(null), pendingSceneChange = useRef(false), pendingSelection = useRef<{ event: SceneEntitySelection; token: typeof model.selectionToken } | null>(null);
    useSyncExternalStore(embedded?.subscribe || noSubscribe, embedded?.getSnapshot || zero, zero);
    const registered = useInsightValue(model.scope.filterSources(option.filterScope || '', false));
    const scenes = data ? [...walkComponents(data.scope.events.project(data.document).componentList)].filter(component => (component.key || component.chartConfig?.key) === 'W3DEditor') : [], ref = String(option.sceneRef || '').trim(), matches = ref ? scenes.filter(component => component.id === ref || component.chartConfig?.title === ref) : scenes, target = matches.length === 1 ? matches[0] : null, runtime = target ? embedded?.runtime(target.id) : undefined;
    const fingerprint = useMemo(() => JSON.stringify([target?.option.projectData, target?.option.projectSource]), [target?.option.projectData, target?.option.projectSource]), readiness = target ? embedded?.readiness(target.id) : undefined;
    const currentSceneReady = () => Boolean(readiness && readiness.fingerprint === fingerprint && readiness.ready());
    const fields = option.selectionFields || { entity: option.fields.entity, feature: 'sceneFeature', sceneEntity: 'sceneEntity' }, enabled = Boolean(model.interactive && model.eventsEnabled && option.dataMode === 'bound' && runtime);
    const selectionEntityField = model.ownsDirectSelection ? option.fields.entity : fields.entity;
    const location = resolveEntityLocation(selection, fields, sources, option.dataMode, selectionEntityField), fieldsKey = JSON.stringify(fields), identity = JSON.stringify([target?.id, option.dataMode, fields, selection, selectionEntityField]);
    const loading = model.sourceLoading || Object.values(registered).some(source => source.diagnostics?.status === 'loading');
    const reconcile = (event: SceneEntitySelection, refresh: boolean) => {
        if (!enabled || !option.followSelection || !target || !currentSceneReady() || event.entityRef === null) return;
        const sourceId = 'scene:' + target?.id + ':' + event.featureRef;
        const owned = model.ownsSceneSelection(target.id, event.featureRef);
        if (refresh && (!owned || loading)) return;
        if (owned && loading) {
            if (active.current?.entityRef !== event.entityRef) { active.current = event; pendingSceneChange.current = true; }
            return;
        }
        if (sources.filter(source => source.ref === event.featureRef).length !== 1) {
            if (!refresh && loading) pendingSelection.current = { event, token: model.selectionToken };
            setMappingError('场景中没有唯一匹配的实体来源');
            if (owned && !loading) model.releaseSceneSelection(target.id, event.featureRef);
            return;
        }
        const otherRows = Object.entries(registered).sort(([a], [b]) => a.localeCompare(b)).flatMap(([, source]) => source.rows), rows = [...new Set([...model.sourceRows, ...otherRows])];
        const mapped = resolveBusinessEntity(rows, fields, event.featureRef, event.entityRef);
        if (!mapped.rows.length) {
            if (!refresh && loading) pendingSelection.current = { event, token: model.selectionToken };
            setMappingError(mapped.error || (loading ? '数据源正在加载，暂不能确认场景映射' : '所选场景实体尚未映射业务实体'));
            if (owned && !loading) model.releaseSceneSelection(target.id, event.featureRef);
            return;
        }
        const identities = option.selectionMode === 'records' ? recordIdentities(mapped.rows, option.fields.eventId) : null;
        const changedScene = pendingSceneChange.current || active.current?.featureRef === event.featureRef && active.current.entityRef !== event.entityRef;
        if (identities?.error || owned && identities && !changedScene && (!selection?.recordValues || identities.values.length !== selection.recordValues.length || identities.values.some(value => !selection.recordValues!.includes(value)))) {
            setMappingError(identities?.error || '记录身份已变化，请重新选择场景实体');
            if (owned) model.releaseSceneSelection(target.id, event.featureRef);
            return;
        }
        setMappingError('');
        const sameEntity = selection?.entityValues?.length === 1 && Object.is(selection.entityValues[0], mapped.values[0]);
        if (sameEntity && !owned) return;
        const label = String(mapped.rows[0][option.fields.name] ?? mapped.values[0]);
        if (owned && sameEntity && selection?.label === label && JSON.stringify(selection.rows) === JSON.stringify(mapped.rows)) return;
        active.current = event; pendingSceneChange.current = false; pendingSelection.current = null;
        model.select(mapped.rows, label, mapped.values[0], sourceId, false, fields.entity);
    };
    const receive = (event: SceneEntitySelection) => {
        if (!enabled || !option.followSelection || !target || !currentSceneReady()) return;
        if (event.entityRef === null) {
            if (pendingSelection.current?.event.featureRef === event.featureRef) pendingSelection.current = null;
            if (!event.clearedEntityRef || location.target?.entityRef === event.clearedEntityRef) {
                model.releaseSceneSelection(target.id, event.featureRef);
                if (active.current?.featureRef === event.featureRef) active.current = null;
            }
            return;
        }
        pendingSelection.current = null;
        reconcile(event, false);
    };
    const receiver = useRef(receive); useLayoutEffect(() => { receiver.current = receive; });
    const binding = useRef<ReturnType<typeof bindSceneEntitySelections> | null>(null);
    const sync = () => {
        const ready = currentSceneReady(); setSceneReady(ready);
        if (!ready) return;
        const next = sceneEntitySources(runtime?.getScene()); setSources(before => JSON.stringify(before) === JSON.stringify(next) ? before : next); binding.current?.sync();
    };
    useEffect(() => {
        generation.current++; active.current = null; pendingSceneChange.current = false; pendingSelection.current = null; setBusy(false); setError(''); setMappingError(''); sync();
        if (runtime && enabled) binding.current = bindSceneEntitySelections(runtime.getScene, event => receiver.current(event), { emitRepeated: true, emitRemoval: true });
        return () => { generation.current++; binding.current?.dispose(); binding.current = null; };
    }, [runtime, enabled]);
    const lease = useRef<{ id: string; runtime: unknown; scope: typeof model.scope; group: string; filterGroup: string; sample: boolean; fields: string; selectionMode: string; release: typeof model.releaseSceneSelection } | null>(null), leaseEpoch = useRef(0);
    useEffect(() => {
        const current = enabled && option.followSelection && target && runtime ? { id: target.id, runtime, scope: model.scope, group: String(option.interactionScope || ''), filterGroup: String(option.filterScope || ''), sample: model.sample, fields: fieldsKey, selectionMode: String(option.selectionMode || ''), release: model.releaseSceneSelection } : null;
        const previous = lease.current;
        if (previous && (!current || previous.id !== current.id || previous.runtime !== current.runtime || previous.scope !== current.scope || previous.group !== current.group || previous.filterGroup !== current.filterGroup || previous.sample !== current.sample || previous.fields !== current.fields || previous.selectionMode !== current.selectionMode)) {
            previous.release(previous.id); active.current = null; pendingSceneChange.current = false; pendingSelection.current = null; setMappingError('');
        }
        lease.current = current; const epoch = ++leaseEpoch.current;
        return () => {
            // StrictMode 的模拟卸载后会立刻重新绑定，只有真正释放时才清理选择。
            queueMicrotask(() => { if (leaseEpoch.current === epoch) { lease.current?.release(lease.current.id); lease.current = null; } });
        };
    }, [enabled, option.followSelection, target?.id, runtime, model.scope, option.interactionScope, option.filterScope, option.selectionMode, model.sample, fieldsKey]);
    useEffect(() => {
        generation.current++; locateRequest.current?.abort(); locateRequest.current = null; setBusy(false); setError('');
        return () => { generation.current++; locateRequest.current?.abort(); locateRequest.current = null; };
    }, [identity, fingerprint, readiness]);
    useEffect(() => { sync(); }, [fingerprint, readiness]);
    useEffect(() => {
        const pending = pendingSelection.current;
        if (pending && model.selectionToken !== pending.token) pendingSelection.current = null;
        else if (pending && !loading) { pendingSelection.current = null; reconcile(pending.event, false); return; }
        const event = active.current;
        if (!event || !target) { if (selection) setMappingError(''); return; }
        if (!model.ownsSceneSelection(target.id, event.featureRef)) { active.current = null; pendingSceneChange.current = false; if (selection) setMappingError(''); return; }
        reconcile(event, true);
    }, [model.sourceRows, model.sourceLoading, model.selectionToken, registered, selection, sources, fieldsKey, option.selectionMode, enabled, option.followSelection, target?.id, sceneReady]);
    useControlClock(Boolean(enabled && visible), 1000, sync);
    const locate = async () => {
        if (!enabled || !runtime || !target || !embedded || busy) return;
        const run = ++generation.current, controller = new AbortController(); locateRequest.current = controller; setBusy(true);
        try {
            await embedded.whenDocumentReady(target.id, fingerprint, controller.signal, true); if (run !== generation.current || embedded.runtime(target.id) !== runtime) return;
            const scene = runtime.getScene(), resolved = resolveEntityLocation(selection, fields, sceneEntitySources(scene), option.dataMode, selectionEntityField); if (!resolved.target) { setError(resolved.error); return; }
            const component = sceneEntities(scene).find(component => sceneFeatureRef(component) === resolved.target?.ref); await selectSceneEntity(scene, component, resolved.target.entityRef, true); if (run === generation.current) setError('');
        } catch (reason) { if (run === generation.current) setError(reason instanceof Error ? reason.message : '场景定位失败'); }
        finally { if (locateRequest.current === controller) locateRequest.current = null; if (run === generation.current) setBusy(false); }
    };
    const missing = !target ? scenes.length > 1 || matches.length > 1 ? '存在多个场景，请指定目标场景' : '请绑定已有三维场景' : !runtime ? '场景尚未就绪' : '';
    const waiting = Boolean(loading && active.current && target && model.ownsSceneSelection(target.id, active.current.featureRef));
    return <div className="monitor-scene-locate"><Button size="sm" disabled={!enabled || busy || waiting || selection?.entityValues?.length !== 1} onClick={() => { void locate(); }}>定位所选设备</Button><span role="status">{mappingError || error || missing || (waiting ? '正在更新实体映射…' : location.error)}</span></div>;
}
