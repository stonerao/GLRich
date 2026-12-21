import { useEffect, useMemo, useRef, useState } from 'react';
import {
    fetchIndustrialTasks,
    type IndustrialActionRef,
    type IndustrialEntity
} from '../../../../api/industrial';
import { readToken } from '../../../../api/client';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { sceneComponentType, sceneFeatureRef } from '../../monitor/scene-adapter';
import { useVideoScene } from '../../monitor/video/scene';
import { useRuntimeOutputs } from '../../runtime/useOutputs';
import type { ScreenRendererProps } from '../../types';
import type { IndustrialHostState } from '../../w3d/industrial/model';
import {
    uniqueSource,
    type IndustrialControlSnapshot,
    type IndustrialVisualCommand
} from '../controls/model';

type EntryAction = Extract<IndustrialActionRef, 'task.create' | 'observation.create'>;
interface Props extends ScreenRendererProps {
    snapshot: IndustrialControlSnapshot | null;
    scene: ReturnType<typeof useVideoScene>;
    active: boolean;
    busy: boolean;
    hostStatus: () => IndustrialHostState | undefined;
    visual: (command: IndustrialVisualCommand) => Promise<boolean>;
}

export function useIndustrialObjects({
    component,
    snapshot,
    scene,
    active,
    busy,
    hostStatus,
    visual
}: Props) {
    const option = component.option,
        scope = useInsightScope(),
        context = usePageControlContext(),
        events = useComponentEvent(component),
        visible = usePageVisibility();
    const group = String(option.interactionScope || ''),
        message = useInsightValue(scope.channel(group)),
        actor = readToken();
    const host = snapshot?.context,
        controls = snapshot?.controls;
    const hostIdentity = (value?: IndustrialHostState) =>
        JSON.stringify([
            scene.target?.id,
            actor,
            value?.businessProjectId,
            value?.sessionId,
            value?.sessionState?.generation,
            value?.sessionState?.configVersion
        ]);
    const hostStamp = (value?: IndustrialHostState) =>
        JSON.stringify([
            hostIdentity(value),
            value?.phase,
            value?.mode,
            value?.canWriteBusiness,
            value?.version
        ]);
    const identity = hostIdentity(host),
        expectedHost = hostStamp(host);
    const hostIsCurrent = () => readToken() === actor && hostStamp(hostStatus()) === expectedHost;
    const [selection, setSelection] = useState<{
        identity: string;
        runtime: typeof scene.runtime;
        id: string;
    } | null>(null);
    const [sources, setSources] = useState<{
        identity: string;
        patrol: string | null;
        tracker: string | null;
    }>({ identity: '', patrol: null, tracker: null });
    const [permission, setPermission] = useState<{
        key: string;
        entities: IndustrialEntity[];
        error: string;
    }>({ key: '', entities: [], error: '' });
    const [noticeState, setNoticeState] = useState<{ binding: object; value: string } | null>(null),
        [permissionTick, setPermissionTick] = useState(0);
    const [entryRequest, setEntryRequest] = useState<{ identity: string; id: string; sequence: number } | null>(null);
    const entrySequence = useRef(0), pendingEntry = useRef<{ identity: string; id: string; sequence: number } | null>(null), mounted = useRef(false);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; entrySequence.current++; pendingEntry.current = null; }; }, []);
    const selectedId =
        selection?.identity === identity && selection.runtime === scene.runtime ? selection.id : '';
    const noticeBinding = useMemo(() => ({}), [identity, scene.runtime, group, selectedId, active]);
    const noticeBindingRef = useRef(noticeBinding);
    noticeBindingRef.current = noticeBinding;
    const notice = noticeState?.binding === noticeBinding ? noticeState.value : '';
    const setNotice = (value: string) =>
        setNoticeState(value ? { binding: noticeBinding, value } : null);
    const selected = controls?.objects.find((item) => item.id === selectedId) || null;
    const inspector = controls?.inspectors.find((item) => item.id === selected?.id) || null;
    const kind: 'patrol' | 'tracker' = inspector ? 'patrol' : 'tracker',
        availableSources = snapshot?.[kind === 'patrol' ? 'patrols' : 'trackers'] || [];
    const configured =
        sources.identity === identity && sources[kind] !== null
            ? sources[kind]!
            : String(option[kind === 'patrol' ? 'patrolRef' : 'trackerRef'] || '');
    const source = uniqueSource(availableSources, configured);
    const enabled = Boolean(active && host?.phase === 'ready' && controls),
        currentEntity = selected?.id || null;
    useRuntimeOutputs(component.id, { currentEntity }, option.dataMode === 'bound');

    const selectionState = useRef({
        identity,
        runtime: scene.runtime,
        active,
        option,
        snapshot,
        selectedId,
        source,
        kind,
        sources,
        hostIsCurrent
    });
    selectionState.current = {
        identity,
        runtime: scene.runtime,
        active,
        option,
        snapshot,
        selectedId,
        source,
        kind,
        sources,
        hostIsCurrent
    };
    const entryHostIsCurrent = useRef(hostIsCurrent);
    entryHostIsCurrent.current = hostIsCurrent;
    const selectionIdentity = useRef<{
        identity: string;
        runtime: typeof scene.runtime;
        ignored: typeof message;
        applied: typeof message;
    } | null>(null);
    const setId = (id: string) => setSelection({ identity, runtime: scene.runtime, id });
    useEffect(() => {
        if (!enabled || !selectedId || controls?.objects.some((item) => item.id === selectedId))
            return;
        setId('');
        const channel = scope.channel(group);
        if ((channel.value?.ownerId || channel.value?.sourceId) === component.id)
            channel.value = null;
    }, [enabled, identity, selectedId, controls?.objects, scope, group, component.id]);
    useEffect(() => {
        if (!enabled) return;
        if (
            selectionIdentity.current?.identity !== identity ||
            selectionIdentity.current.runtime !== scene.runtime
        ) {
            const previous = selectionIdentity.current;
            selectionIdentity.current = {
                identity,
                runtime: scene.runtime,
                ignored: previous ? message : null,
                applied: null
            };
            const channel = scope.channel(group);
            if (previous && (channel.value?.ownerId || channel.value?.sourceId) === component.id)
                channel.value = null;
        }
        if (
            !option.followSelection ||
            !hostIsCurrent() ||
            !message ||
            message === selectionIdentity.current.ignored ||
            message === selectionIdentity.current.applied ||
            message.sample ||
            message.sourceId === component.id
        )
            return;
        const values = message.selection?.entityValues;
        if (values?.length !== 1) return;
        const match = controls?.objects.find((item) => item.id === String(values[0]));
        if (match) {
            selectionIdentity.current.applied = message;
            if (match.id !== selectedId) setId(match.id);
        }
    }, [
        enabled,
        identity,
        scene.runtime,
        option.followSelection,
        message,
        controls?.objects,
        selectedId,
        component.id,
        scope,
        group
    ]);
    useEffect(() => {
        if (!active || option.dataMode !== 'bound' || !scene.runtime) return;
        const bindings = new Map<any, () => void>();
        const sync = () => {
            const runtimeScene: any = scene.runtime?.getScene();
            const items: any[] = [
                ...(
                    runtimeScene?.componentManager?.components ||
                    runtimeScene?.components ||
                    new Map()
                ).values()
            ];
            const current = new Set(
                items.filter((item) =>
                    ['InspectionPatrol', 'RealtimeEntityTracker'].includes(sceneComponentType(item))
                )
            );
            for (const [item, off] of bindings)
                if (!current.has(item)) {
                    off();
                    bindings.delete(item);
                }
            for (const item of current) {
                if (bindings.has(item)) continue;
                const handler = (data: { id?: unknown; entity?: unknown }) => {
                    const state = selectionState.current;
                    if (
                        !state.active ||
                        !state.option.followSelection ||
                        !state.hostIsCurrent() ||
                        state.runtime !== scene.runtime
                    )
                        return;
                    const featureKind =
                            sceneComponentType(item) === 'InspectionPatrol' ? 'patrol' : 'tracker',
                        featureRef = sceneFeatureRef(item);
                    const available =
                        state.snapshot?.[featureKind === 'patrol' ? 'patrols' : 'trackers'] || [];
                    const configuredRef =
                        state.sources.identity === state.identity &&
                        state.sources[featureKind] !== null
                            ? state.sources[featureKind]
                            : String(
                                  state.option[
                                      featureKind === 'patrol' ? 'patrolRef' : 'trackerRef'
                                  ] || ''
                              );
                    if (
                        !available.some((source) => source.ref === featureRef) ||
                        (configuredRef && configuredRef !== featureRef)
                    )
                        return;
                    const id = data.entity == null ? '' : String(data.id ?? '');
                    if (id) {
                        if (!state.snapshot?.controls?.objects.some((entity) => entity.id === id))
                            return;
                        const inspector = state.snapshot.controls.inspectors.some(
                            (entity) => entity.id === id
                        );
                        if (inspector !== (featureKind === 'patrol')) return;
                    } else if (state.kind !== featureKind || state.source?.ref !== featureRef)
                        return;
                    if (id !== state.selectedId)
                        setSelection({ identity: state.identity, runtime: state.runtime, id });
                };
                item.on('entitySelected', handler);
                bindings.set(item, () => item.off('entitySelected', handler));
            }
        };
        sync();
        const timer = setInterval(sync, 1000);
        return () => {
            clearInterval(timer);
            for (const off of bindings.values()) off();
        };
    }, [active, option.dataMode, scene.runtime]);
    useEffect(
        () => () => {
            const channel = scope.channel(group);
            if ((channel.value?.ownerId || channel.value?.sourceId) === component.id)
                channel.value = null;
        },
        [scope, group, component.id]
    );

    const permissionKey = JSON.stringify([
        identity,
        host?.phase,
        host?.mode,
        host?.canWriteBusiness,
        host?.version,
        controls?.sessionId,
        controls?.version
    ]);
    const canRead = Boolean(
        enabled &&
        host?.mode === 'remote' &&
        host.canWriteBusiness &&
        host.businessProjectId &&
        host.sessionId &&
        host.version === controls?.version &&
        host.sessionId === controls?.sessionId
    );
    useControlClock(canRead && visible, 5000, () => setPermissionTick((value) => value + 1));
    useEffect(() => {
        if (!canRead || !hostIsCurrent() || !host?.businessProjectId || !host.sessionId) return;
        const abort = new AbortController(),
            expected = {
                project: host.businessProjectId,
                session: host.sessionId,
                version: host.version,
                generation: host.sessionState?.generation,
                config: host.sessionState?.configVersion
            };
        void fetchIndustrialTasks(expected.project, expected.session, abort.signal)
            .then((result) => {
                if (abort.signal.aborted || readToken() !== actor) return;
                if (
                    result.session.id !== expected.session ||
                    result.session.businessProjectId !== expected.project ||
                    result.session.version !== expected.version ||
                    result.session.state.generation !== expected.generation ||
                    result.session.state.configVersion !== expected.config
                )
                    throw Error('业务会话版本尚未同步');
                setPermission({ key: permissionKey, entities: result.entities, error: '' });
            })
            .catch((reason) => {
                if (!abort.signal.aborted && readToken() === actor)
                    setPermission({
                        key: permissionKey,
                        entities: [],
                        error: reason instanceof Error ? reason.message : '业务对象读取失败'
                    });
            });
        return () => abort.abort();
    }, [canRead, permissionKey, permissionTick, actor]);
    const entities = canRead && permission.key === permissionKey ? permission.entities : [];
    const target = selected?.inspectionTarget?.entityId || selected?.id || '';
    const candidates = entities.filter(
        (item) => item.origin === 'operations' && [item.ref, item.entityId].includes(target)
    );
    const businessEntity = candidates.length === 1 ? candidates[0] : null;
    const allows = (action: EntryAction) =>
        enabled && !busy && !(entryRequest?.identity === identity && entryRequest.id === selectedId) && !(pendingEntry.current?.identity === identity && pendingEntry.current.id === selectedId) && businessEntity?.availableActions.includes(action) === true;
    const entry = async (actionRef: EntryAction) => {
        if (!allows(actionRef) || !businessEntity || !context || !scene.target || !hostIsCurrent())
            return;
        const sequence = ++entrySequence.current;
        pendingEntry.current = { identity, id: selectedId, sequence };
        setEntryRequest(pendingEntry.current);
        setNotice('正在打开业务填写入口…');
        let message: string;
        try {
            const accepted = await context.scope.industrialEntries.requestAsync({
                sceneId: scene.target.id,
                interactionScope: group,
                actionRef,
                origin: 'operations',
                entityRef: businessEntity.ref,
                ...(inspector ? { inspectorRef: inspector.id } : {})
            });
            message = accepted ? '已打开业务填写入口，请填写并提交' : '请在同一联动组配置唯一可用的任务工作台或巡视面板';
        } catch (reason) { message = reason instanceof Error ? reason.message : '业务填写入口打开失败'; }
        if (!mounted.current || entrySequence.current !== sequence) return;
        pendingEntry.current = null;
        setEntryRequest(null);
        if (noticeBindingRef.current === noticeBinding && entryHostIsCurrent.current()) setNotice(message);
    };
    const select = (id: string) => {
        if (!enabled || busy || !hostIsCurrent()) return;
        const entity = controls?.objects.find((item) => item.id === id);
        if (!entity) return;
        setId(entity.id);
        setNotice('');
        const entityInspector = controls?.inspectors.find((item) => item.id === entity.id),
            entityKind = entityInspector ? 'patrol' : 'tracker';
        const ref =
            sources.identity === identity && sources[entityKind] !== null
                ? sources[entityKind]!
                : String(option[entityKind === 'patrol' ? 'patrolRef' : 'trackerRef'] || '');
        const entitySource = uniqueSource(
            snapshot?.[entityKind === 'patrol' ? 'patrols' : 'trackers'] || [],
            ref
        );
        scope.publish(group, {
            sourceId: component.id,
            ownerId: component.id,
            sample: false,
            selection: {
                kind: 'rows',
                label: entity.name,
                rows: [
                    {
                        ...entity,
                        entity: entity.id,
                        sceneEntity: entity.id,
                        sceneFeature: entitySource?.ref || ''
                    }
                ],
                entityValues: [entity.id]
            }
        });
        void events.emit('entityChange', {
            value: entity.id,
            data: entity,
            componentId: component.id
        });
        if (entitySource?.status.ready)
            void visual({
                action: 'select',
                kind: entityKind,
                featureRef: entitySource.ref,
                entityRef: entity.id
            });
    };
    const chooseSource = (value: string) => {
        setSources((previous) => ({
            identity,
            patrol: previous.identity === identity ? previous.patrol : null,
            tracker: previous.identity === identity ? previous.tracker : null,
            [kind]: value
        }));
    };
    return {
        selected,
        inspector,
        source,
        sources: availableSources,
        configured,
        kind,
        select,
        chooseSource,
        allows,
        entry,
        notice,
        permissionError: canRead && permission.key === permissionKey ? permission.error : '',
        ready: enabled
    };
}
