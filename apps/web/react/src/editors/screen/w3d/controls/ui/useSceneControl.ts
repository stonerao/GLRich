import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findComponentById, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { readToken } from '../../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../../data/provider';
import { resolveSceneTarget, useVideoScene } from '../../../monitor/video/scene';
import { useEmbeddedScenes } from '../../scope';
import { useControlClock, usePageVisibility } from '../../../controls/clock';
import type { ScreenRendererProps } from '../../../types';
import { createSceneControlHandler, type SceneControl, type SceneSnapshot } from '../scene';
import type { SceneTrackingTarget } from '../tracking';
import type { SceneControlOption } from './model';

interface SceneClient { refresh(): Promise<boolean>; execute(control: SceneControl, event?: DataRecord): Promise<boolean>; retainTracking(target: SceneTrackingTarget | null): void }

function authorBinding(component?: ScreenComponent): string {
    if (!component) return '';
    const option = component.option, fields = record(option.selectionFields);
    return JSON.stringify([component.key || component.chartConfig?.key, option.runtimeMode, option.targetKind, option.sceneRef,
        option.controlMode, option.featureRef, option.dataMode, option.interactionScope, option.filterScope, option.followSelection,
        fields.entity, fields.feature, fields.sceneEntity]);
}

export function useSceneControl(props: ScreenRendererProps, inspectReadonly = false, commandIdentity = '', requireBound = false) {
    const { component, editing, interacting } = props, option = component.option as unknown as SceneControlOption, context = usePageControlContext(), events = useComponentEvent(component), scene = useVideoScene(option.sceneRef || ''), scenes = useEmbeddedScenes(), visible = usePageVisibility(), actor = readToken();
    const unbound = requireBound && option.dataMode !== 'bound';
    const enabled = (events.enabled || inspectReadonly) && !unbound && option.dataMode !== 'pending' && option.dataMode !== 'sample', interactive = Boolean(enabled && events.enabled && (!editing || interacting));
    const fingerprint = useMemo(() => JSON.stringify([scene.target?.option.projectData, scene.target?.option.projectSource]), [scene.target?.option.projectData, scene.target?.option.projectSource]);
    const readiness = scene.target ? scenes?.readiness(scene.target.id) : undefined;
    const optionBinding = JSON.stringify([option.featureRef, option.controlMode, option.dataMode, option.interactionScope, option.filterScope, option.followSelection, option.selectionFields]);
    const key = JSON.stringify([scene.target?.id, scene.businessKey, option.sceneRef, enabled, events.enabled, optionBinding, commandIdentity]);
    const savedBinding = context?.session ? authorBinding(findComponentById(context.document, component.id)) : '';
    const binding = useMemo(() => ({}), [context?.scope, context?.session, scenes, readiness, scene.runtime, key, fingerprint, savedBinding, actor, component.id]);
    const latest = useRef({ binding, events, interactive }); latest.current = { binding, events, interactive };
    const interaction = useRef({ interactive, revision: 0 });
    if (interaction.current.interactive !== interactive) interaction.current = { interactive, revision: interaction.current.revision + 1 };
    const client = useRef<SceneClient | null>(null), trackingTarget = useRef<SceneTrackingTarget | null | undefined>(undefined);
    const [busyBinding, setBusy] = useState<object | null>(null), [view, setView] = useState<{ binding: object; instance: unknown; snapshot: SceneSnapshot | null; error: string } | null>(null);
    const busy = busyBinding === binding;
    const current = view?.binding === binding && view.instance === scene.runtime?.getScene() ? view : null;
    const [owner] = useState(() => `${component.id}:scene-control:${crypto.randomUUID()}`);
    const setTrackingTarget = useCallback((target: SceneTrackingTarget | null) => { trackingTarget.current = target; client.current?.retainTracking(target); }, []);
    useLayoutEffect(() => { if (!interactive) client.current?.retainTracking(null); }, [interactive]);
    useEffect(() => {
        if (!enabled || !context || !scenes || !scene.runtime || !scene.target) { client.current = null; return; }
        const runtime = scene.runtime, { scope, session } = context, sceneId = scene.target.id, abort = new AbortController();
        let disposed = false, reading = false, acting = false, refreshAfterAction = false;
        type RuntimeScene = ReturnType<typeof runtime.getScene>;
        let instance: RuntimeScene = null, confirmedScene: RuntimeScene = null;
        let handler: ReturnType<typeof createSceneControlHandler> | null = null;
        const sceneDocumentCurrent = () => {
            if (!session) return true;
            const document = session.getSnapshot().document;
            if (savedBinding && authorBinding(findComponentById(document, component.id)) !== savedBinding) return false;
            const target = resolveSceneTarget(scope.events.project(document), option.sceneRef || '').target;
            return target?.id === sceneId && JSON.stringify([target.option.projectData, target.option.projectSource]) === fingerprint;
        };
        // 命令等待期间，页面会话可能已经修改，属性面板还没有重新渲染。
        const isCurrent = () => !disposed && latest.current.binding === binding && readToken() === actor &&
            scenes.runtime(sceneId) === runtime && scenes.readiness(sceneId) === readiness && sceneDocumentCurrent();
        const assertCurrent = () => { if (!isCurrent()) throw Error('场景来源、页面或身份已变化，请重新操作'); };
        const ready = async () => { await scenes.whenDocumentReady(sceneId, fingerprint, abort.signal, true); assertCurrent(); };
        const controlHandler = () => {
            const next = runtime.getScene(); if (!next) throw Error('三维场景尚未就绪');
            if (next !== instance) { handler?.dispose(); handler = createSceneControlHandler(); instance = next; }
            return handler!;
        };
        const publish = (snapshot: SceneSnapshot | null, error = '') => {
            confirmedScene = snapshot ? instance : null;
            setView({ binding, instance, snapshot, error });
        };
        const inspect = async () => {
            const control = controlHandler(), expected = instance, snapshot = await control(expected, { type: 'inspect' }) as SceneSnapshot; assertCurrent();
            if (runtime.getScene() !== expected) { handler?.dispose(); handler = null; instance = null; throw Error('场景实例已被替换，请刷新'); }
            publish(snapshot); return snapshot;
        };
        const refresh = async () => {
            if (reading || acting || !isCurrent()) return false; reading = true;
            try { await ready(); await inspect(); return true; }
            catch (reason) { if (isCurrent()) publish(null, reason instanceof Error ? reason.message : '场景目录读取失败'); return false; }
            finally { reading = false; if (!disposed && !acting && refreshAfterAction) { refreshAfterAction = false; void refresh(); } }
        };
        const execute = async (control: SceneControl, event?: DataRecord) => {
            if (acting || !latest.current.interactive || !isCurrent()) return false;
            let expected = runtime.getScene();
            if (confirmedScene && confirmedScene !== expected) return false;
            acting = true; setBusy(binding);
            const revision = interaction.current.revision, active = () => latest.current.interactive && interaction.current.revision === revision;
            try {
                await ready(); if (!active() || expected && runtime.getScene() !== expected) return false;
                const matchesTracking = () => control.type !== 'tracking' || control.action !== 'follow' || control.owner !== owner || trackingTarget.current === undefined || Boolean(trackingTarget.current && trackingTarget.current.ref === control.ref && trackingTarget.current.entityRef === control.entityRef);
                if (!matchesTracking()) return false;
                const transport = controlHandler(); expected = instance;
                const data = await transport(expected, control); assertCurrent(); if (!active()) return false;
                if (runtime.getScene() !== expected) { transport.dispose(); throw Error('场景实例已被替换，本次回执已取消'); }
                if (!matchesTracking()) { retainTracking(trackingTarget.current || null); return false; }
                await inspect(); assertCurrent(); if (!active() || runtime.getScene() !== expected) return false;
                if (!matchesTracking()) { retainTracking(trackingTarget.current || null); return false; }
                await latest.current.events.emit('controlSuccess', { action: control.type, data, componentId: component.id });
                if (event) { assertCurrent(); if (!active() || runtime.getScene() !== expected || !matchesTracking()) return false; await latest.current.events.emit('dataChange', { ...event, componentId: component.id }); }
                return true;
            } catch (reason) {
                if (isCurrent() && active() && (!expected || runtime.getScene() === expected)) { const message = reason instanceof Error ? reason.message : '场景控制失败'; publish(null, message); await latest.current.events.emit('controlError', { action: control.type, message, componentId: component.id }); }
                return false;
            } finally { acting = false; if (!disposed) { setBusy(null); if (refreshAfterAction && !reading) { refreshAfterAction = false; void refresh(); } } }
        };
        const retainTracking = (target: SceneTrackingTarget | null) => { if (handler?.retainTracking(owner, target)) { if (acting || reading) refreshAfterAction = true; else void refresh(); } };
        const owned = { refresh, execute, retainTracking }; client.current = owned; void refresh();
        return () => { disposed = true; abort.abort(); handler?.dispose(); if (client.current === owned) client.current = null; };
    }, [binding]);
    useControlClock(Boolean(enabled && visible && scene.runtime), 3000, () => { void client.current?.refresh(); });
    const message = option.dataMode === 'sample' ? '示例数据不会控制实际场景' : option.dataMode === 'pending' || unbound ? '待接入场景与业务映射' : !events.enabled ? '当前审核为只读，场景控制已暂停' : scene.message || current?.error || (!current?.snapshot ? '等待目标场景就绪' : '');
    return { option, scene, snapshot: current?.snapshot || null, instance: current?.instance, busy, interactive, owner, message, disabled: !interactive || busy || !current?.snapshot, setTrackingTarget, refresh: () => client.current?.refresh() || Promise.resolve(false), execute: (control: SceneControl, event?: DataRecord) => client.current?.execute(control, event) || Promise.resolve(false) };
}
