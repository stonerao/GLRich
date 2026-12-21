import { useEffect, useMemo, useRef, useState } from 'react';
import { findComponentById } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { usePageControlContext, useComponentEvent } from '../../data/provider';
import { usePageVisibility } from '../../controls/clock';
import { useVideoScene, useVideoSceneReadiness } from '../../monitor/video/scene';
import { useEmbeddedScenes } from '../../w3d/scope';
import type { IndustrialControlSnapshot, IndustrialVisualCommand } from '../controls/model';
import type { ScreenRendererProps } from '../../types';
import { createWorkspaceRuntime } from './runtime';
import { useIndustrialObjects } from './useObjects';

type Transport = ReturnType<typeof createWorkspaceRuntime>;
type Receipt = Awaited<ReturnType<Transport['request']>>;

export function useIndustrialControls(props: ScreenRendererProps) {
    const { component, editing, interacting } = props,
        option = component.option,
        context = usePageControlContext(),
        events = useComponentEvent(component);
    const scene = useVideoScene(String(option.sceneRef || '')),
        embedded = useEmbeddedScenes(),
        actor = readToken(), visible = usePageVisibility();
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const active =
        context?.eventsEnabled === true &&
        option.dataMode === 'bound' &&
        (!editing || interacting === true);
    const binding = useMemo(() => ({}), [context?.scope, embedded, scene.target?.id, scene.runtime, scene.businessKey, fingerprint, readiness, component.id, option.dataMode, actor, active]);
    const [stateBinding, setStateBinding] = useState(binding);
    const [storedSnapshot, setSnapshot] = useState<IndustrialControlSnapshot | null>(null),
        [storedError, setError] = useState(''),
        [storedReadError, setReadError] = useState(''),
        [storedBusy, setBusy] = useState(false);
    const snapshot = stateBinding === binding ? storedSnapshot : null,
        error = stateBinding === binding ? storedError : '',
        readError = stateBinding === binding ? storedReadError : '',
        busy = stateBinding === binding ? storedBusy : false;
    const [owner] = useState(() => component.id + ':industrial-control:' + crypto.randomUUID());
    const adapter = useRef<Transport | null>(null),
        refreshRef = useRef<() => Promise<IndustrialControlSnapshot | null>>(async () => null),
        invalidateRef = useRef<() => void>(() => {}),
        busyRef = useRef(false);
    const lease = useRef<{ kind: 'patrol' | 'tracker'; featureRef: string } | null>(null);
    const hostIdentity = (value?: IndustrialControlSnapshot['context']) =>
        JSON.stringify([
            value?.mode,
            value?.businessProjectId,
            value?.sessionId,
            value?.sessionState?.generation,
            value?.sessionState?.configVersion
        ]);
    const expectedIdentity = hostIdentity(snapshot?.context),
        expectedVersion = snapshot?.context.version,
        expectedWrite = snapshot?.context.canWriteBusiness;
    const confirmedBinding = useRef<typeof binding | null>(null), confirmedScene = useRef<unknown>(null), visibilityEpoch = useRef(0);
    const renderEpoch = visibilityEpoch.current;
    const sceneDocumentCurrent = () => {
        if (!context?.session || !scene.target) return true;
        const document = context.scope.events.project(context.session.getSnapshot().document), target = findComponentById(document, scene.target.id);
        return Boolean(target && (target.key || target.chartConfig?.key) === 'W3DEditor' && JSON.stringify([target.option.projectData, target.option.projectSource]) === fingerprint);
    };
    const latest = useRef({ active, events, binding });
    latest.current = { active: active && visible, events, binding };
    useEffect(() => {
        setStateBinding(binding);
        setSnapshot(null);
        setError('');
        setReadError('');
        setBusy(false);
        busyRef.current = false;
        lease.current = null;
        confirmedBinding.current = null;
        confirmedScene.current = null;
        if (!context || !scene.target || !scene.runtime || option.dataMode !== 'bound') return;
        const runtime = scene.runtime,
            id = scene.target.id,
            transport = createWorkspaceRuntime(
                component.id,
                () => runtime.getScene(),
                () => embedded?.industrial(id)
            ),
            output = context.scope.overlays.createOwner(), abort = new AbortController();
        adapter.current = transport;
        let disposed = false,
            reading: Promise<IndustrialControlSnapshot | null> | null = null,
            previousClock = '', readGeneration = 0;
        const clearSnapshot = () => {
            confirmedBinding.current = null; confirmedScene.current = null; previousClock = '';
            setSnapshot(null);
            output.batch(() => {
                output.release(component.id, 'option', 'currentDomain');
                output.release(component.id, 'option', 'currentSeconds');
                output.release(component.id, 'option', 'isPlaying');
            });
        };
        invalidateRef.current = clearSnapshot;
        const refresh = () => {
            if (disposed || document.hidden) return Promise.resolve(null);
            if (reading) return reading;
            const run = ++readGeneration;
            if (!readiness?.ready()) clearSnapshot();
            const valid = () => !disposed && !abort.signal.aborted && run === readGeneration && !document.hidden && latest.current.binding === binding && readToken() === actor && sceneDocumentCurrent();
            let attempt!: Promise<IndustrialControlSnapshot | null>;
            attempt = (async () => {
                try {
                    await wait(abort.signal);
                    if (!valid()) return null;
                    const instance = runtime.getScene();
                    if (!instance) throw Error('三维运行场景尚未就绪');
                    const result = await transport.request({
                        operation: 'industrial',
                        industrial: { action: 'controls' }, signal: abort.signal
                    });
                    if (!valid()) return null;
                    if (runtime.getScene() !== instance || embedded?.readiness(id) !== readiness || !readiness?.ready()) throw Error('三维场景来源已变化，请重新操作');
                    if (!result.success) throw Error('工业运行状态读取失败');
                    const data = result.value as IndustrialControlSnapshot,
                        clock = data.controls?.[data.controls.mode];
                    if (lease.current) {
                        const entry = data[
                            lease.current.kind === 'patrol' ? 'patrols' : 'trackers'
                        ].find((item) => item.ref === lease.current?.featureRef);
                        const currentOwner =
                            lease.current.kind === 'patrol'
                                ? entry?.status.view?.owner
                                : entry?.status.runtimeFollow?.owner;
                        if (entry && currentOwner !== owner) lease.current = null;
                    }
                    output.batch(() => {
                        output.set(
                            component.id,
                            'option',
                            'currentDomain',
                            data.controls?.mode || null
                        );
                        output.set(
                            component.id,
                            'option',
                            'currentSeconds',
                            clock?.seconds ?? null
                        );
                        output.set(component.id, 'option', 'isPlaying', clock?.playing || false);
                    });
                    confirmedBinding.current = binding;
                    confirmedScene.current = instance;
                    setSnapshot(data);
                    setReadError('');
                    const stamp = JSON.stringify([
                        data.controls?.sessionId,
                        data.controls?.mode,
                        Math.floor(clock?.seconds ?? -1),
                        clock?.playing,
                        data.controls?.operations.replay
                    ]);
                    if (clock && stamp !== previousClock && latest.current.active) {
                        void latest.current.events.emit('dataChange', {
                            value: clock.seconds,
                            data: {
                                domain: data.controls?.mode,
                                clock,
                                sessionId: data.controls?.sessionId
                            },
                            componentId: component.id
                        });
                        previousClock = stamp;
                    }
                    return data;
                } catch (reason) {
                    if (valid()) {
                        clearSnapshot();
                        setReadError(reason instanceof Error ? reason.message : '等待工业运行服务');
                    }
                    return null;
                } finally {
                    if (reading === attempt) reading = null;
                }
            })();
            reading = attempt;
            return attempt;
        };
        refreshRef.current = refresh;
        const visibility = () => {
            if (document.hidden) { visibilityEpoch.current++; readGeneration++; reading = null; clearSnapshot(); setReadError(''); }
            else void refresh();
        };
        document.addEventListener('visibilitychange', visibility);
        if (!document.hidden) void refresh();
        const timer = setInterval(() => {
            if (!document.hidden) void refresh();
        }, 1000);
        return () => {
            disposed = true;
            abort.abort();
            clearInterval(timer);
            document.removeEventListener('visibilitychange', visibility);
            transport.dispose();
            output.dispose();
            if (refreshRef.current === refresh) refreshRef.current = async () => null;
            if (invalidateRef.current === clearSnapshot) invalidateRef.current = () => {};
            if (adapter.current === transport) {
                adapter.current = null;
                lease.current = null;
            }
        };
    }, [binding]);

    const perform = async (action: string, work: (transport: Transport, current: () => boolean) => Promise<Receipt>) => {
        const transport = adapter.current;
        const status = () =>
            scene.target ? embedded?.industrial(scene.target.id)?.getStatus() : undefined;
        const currentHost = status();
        const instance = confirmedScene.current, epoch = renderEpoch;
        if (!active || document.hidden || epoch !== visibilityEpoch.current || !latest.current.active || latest.current.binding !== binding || confirmedBinding.current !== binding || busyRef.current || !transport || readToken() !== actor) return false;
        if (!sceneDocumentCurrent()) { invalidateRef.current(); setError('三维场景来源已变化，请刷新后重新操作'); void refreshRef.current(); return false; }
        if (
            !currentHost ||
            currentHost.phase !== 'ready' ||
            !instance || scene.runtime?.getScene() !== instance || embedded?.readiness(scene.target!.id) !== readiness || !readiness?.ready() ||
            hostIdentity(currentHost) !== expectedIdentity ||
            currentHost.version !== expectedVersion ||
            currentHost.canWriteBusiness !== expectedWrite
        ) {
            setError('运行会话已变化，请刷新后重新操作');
            void refreshRef.current();
            return false;
        }
        busyRef.current = true;
        setBusy(true);
        setError('');
        const current = () => {
            const value = status();
            return (
                adapter.current === transport &&
                latest.current.binding === binding &&
                latest.current.active &&
                !document.hidden && visibilityEpoch.current === epoch && confirmedBinding.current === binding &&
                confirmedScene.current === instance && scene.runtime?.getScene() === instance && embedded?.readiness(scene.target!.id) === readiness && readiness?.ready() && sceneDocumentCurrent() &&
                readToken() === actor &&
                value?.phase === 'ready' &&
                value.canWriteBusiness === expectedWrite &&
                hostIdentity(value) === expectedIdentity
            );
        };
        try {
            const result = await work(transport, current);
            if (!current()) return false;
            if (!result.success) throw Error('场景功能尚未就绪或控制权已被其他入口占用');
            await events.emit('controlSuccess', {
                action,
                data: result.value,
                componentId: component.id
            });
            if (current()) await refreshRef.current();
            return current();
        } catch (reason) {
            if (current()) {
                const message = reason instanceof Error ? reason.message : '运行操作失败';
                setError(message);
                await events.emit('controlError', { action, message, componentId: component.id });
            }
            return false;
        } finally {
            if (adapter.current === transport) {
                busyRef.current = false;
                setBusy(false);
            }
        }
    };
    const command = (value: { type: string }) =>
        perform(value.type, (transport) =>
            transport.request({
                operation: 'industrial',
                industrial: { action: 'command', command: value }
            })
        );
    const visual = (value: IndustrialVisualCommand) =>
        perform(value.action, async (transport, current) => {
            if ((value.action === 'follow' || value.action === 'view') && lease.current) {
                const released = await transport.request({
                    operation: 'industrial',
                    industrial: {
                        action: 'visual',
                        visual: { action: 'release', ...lease.current, owner }
                    }
                });
                if (!current()) return { success: false, value: null };
                if (!released.success) return released;
                lease.current = null;
            }
            const result = await transport.request({
                operation: 'industrial',
                industrial: { action: 'visual', visual: value }
            });
            if (result.success && !current() && (value.action === 'follow' || value.action === 'view') && adapter.current === transport) {
                try {
                    const released = await transport.request({ operation: 'industrial', industrial: { action: 'visual', visual: { action: 'release', kind: value.kind, featureRef: value.featureRef, owner: value.owner } } });
                    if (!released.success) throw Error('旧视角释放失败');
                } catch {
                    if (adapter.current === transport && latest.current.binding === binding) { lease.current = { kind: value.kind, featureRef: value.featureRef }; setError('旧视角未能释放，请先手动释放视角'); }
                }
                return { success: false, value: null };
            }
            if (
                result.success &&
                current() &&
                (value.action === 'follow' || value.action === 'view')
            )
                lease.current = { kind: value.kind, featureRef: value.featureRef };
            if (
                result.success &&
                adapter.current === transport &&
                value.action === 'release' &&
                lease.current?.kind === value.kind &&
                lease.current.featureRef === value.featureRef
            )
                lease.current = null;
            return result;
        });
    const objects = useIndustrialObjects({
        ...props,
        snapshot,
        scene,
        active: active && visible,
        busy,
        hostStatus: () =>
            scene.target ? embedded?.industrial(scene.target.id)?.getStatus() : undefined,
        visual
    });
    const controls = snapshot?.controls,
        disabled = !visible || !objects.ready || busy,
        selected = objects.selected,
        kind = objects.kind;
    const recovery = controls?.recoveries.find((item) => item.id === selected?.id);
    const recoverable = Boolean(
        snapshot?.context.mode === 'remote' &&
        snapshot.context.canWriteBusiness &&
        controls &&
        snapshot.context.sessionId === controls.sessionId &&
        snapshot.context.version === controls.version &&
        snapshot.context.sessionState?.configVersion === controls.configVersion &&
        snapshot.context.sessionState?.generation === controls.generation
    );
    const selectedRef = useRef(selected?.id);
    selectedRef.current = selected?.id;
    const recover = () => {
        if (!selected || !recovery?.enabled || !recoverable) return;
        const selectedId = selected.id,
            expected = JSON.stringify([
                snapshot?.context.sessionId,
                controls?.configVersion,
                controls?.generation,
                controls?.operationsScenario
            ]);
        void perform('recoverSignal', async (transport, current) => {
            const fresh = await refreshRef.current(),
                state = fresh?.controls,
                host = fresh?.context;
            if (
                !current() ||
                selectedRef.current !== selectedId ||
                !state ||
                !host?.canWriteBusiness ||
                host.mode !== 'remote' ||
                host.phase !== 'ready' ||
                host.sessionId !== state.sessionId ||
                host.version !== state.version ||
                host.sessionState?.configVersion !== state.configVersion ||
                host.sessionState?.generation !== state.generation ||
                expected !==
                    JSON.stringify([
                        host.sessionId,
                        state.configVersion,
                        state.generation,
                        state.operationsScenario
                    ])
            )
                throw Error('业务会话或所选对象已变化，请重新确认');
            const next = state.recoveries.find((item) => item.id === selectedId);
            if (!next?.enabled) throw Error(next?.reason || '当前运行信号不可恢复');
            return transport.request({
                operation: 'industrial',
                industrial: { action: 'command', command: next.command }
            });
        });
    };
    const switchSource = async (value: string) => {
        if (lease.current && (lease.current.kind !== kind || lease.current.featureRef !== value)) {
            if (!(await visual({ action: 'release', ...lease.current, owner }))) return;
        }
        objects.chooseSource(value);
    };
    return {
        option,
        visible,
        scene,
        snapshot,
        error: readError || error,
        busy,
        objects,
        controls,
        disabled,
        selected,
        recovery,
        recoverable,
        recover,
        command,
        owner,
        visual,
        switchSource,
        refresh: async () => {
            const result = await refreshRef.current();
            if (result && latest.current.binding === binding) setError('');
            return result;
        }
    };
}
