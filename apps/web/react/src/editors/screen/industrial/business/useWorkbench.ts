import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { usePageControlContext, useComponentEvent } from '../../data/provider';
import { useInsightScope, useInsightValue } from '../../charts/analysis/scope';
import { useControlClock } from '../../controls/clock';
import { bindSceneEntitySelections } from '../../monitor/scene-adapter';
import { useVideoScene } from '../../monitor/video/scene';
import { useEmbeddedScenes } from '../../w3d/scope';
import { canonical } from '../../w3d/industrial/model';
import type { ScreenRendererProps } from '../../types';
import { IndustrialWorkbench } from './workbench';
import type { IndustrialPanelKind, IndustrialPanelOption } from './model';

export function useIndustrialWorkbench(props: ScreenRendererProps, kind: IndustrialPanelKind) {
    const { component, editing, interacting } = props, context = usePageControlContext(), events = useComponentEvent(component), scope = useInsightScope(), embedded = useEmbeddedScenes();
    const sourceOption = component.option, [local, setLocal] = useState<{ source: DataRecord; patch: DataRecord } | null>(null);
    const option = (local?.source === sourceOption ? { ...sourceOption, ...local.patch } : sourceOption) as unknown as IndustrialPanelOption;
    const scene = useVideoScene(option.sceneRef || ''), host = scene.target ? embedded?.industrial(scene.target.id) || null : null;
    const sourceKey = canonical([scene.target?.option.projectSource, scene.target?.option.projectData]);
    const token = readToken(), hostState = host?.getStatus();
    const selectionIdentity = canonical([scene.target?.id, sourceKey, token, option.dataMode, option.interactionScope, hostState?.businessProjectId, hostState?.sessionId, hostState?.sessionState?.generation, hostState?.sessionState?.configVersion]);
    const change: (patch: DataRecord) => void = patch => {
        if (Object.entries(patch).every(([key, value]) => JSON.stringify(record(latest.current.option)[key]) === JSON.stringify(value))) return;
        latest.current.option = { ...latest.current.option, ...patch } as IndustrialPanelOption;
        if (context?.eventsEnabled) context.scope.events.updateOption(component.id, patch);
        else setLocal(previous => ({ source: sourceOption, patch: { ...(previous?.source === sourceOption ? previous.patch : {}), ...patch } }));
    };
    const latest = useRef({ option, events, change, editing, interacting, scope, context, scene, selectionIdentity }); latest.current = { option, events, change, editing, interacting, scope, context, scene, selectionIdentity };
    const controller = useMemo(() => new IndustrialWorkbench(component.id, kind, option, {
        change: patch => latest.current.change(patch),
        emit: (trigger, payload) => { const state = latest.current; if (!state.editing && state.events.enabled) void state.events.emit(trigger, payload); },
        publishTask: task => {
            const state = latest.current; state.scope.publish(state.option.interactionScope, { sourceId: component.id, ownerId: component.id, sample: state.option.dataMode === 'sample', selection: { kind: 'rows', label: task.title, rows: [{ ...task, entity: task.entityId, sceneEntity: task.sourceRef }], entityValues: [task.entityId] } });
        },
        requestEntry: entry => latest.current.context?.scope.industrialEntries.requestAsync(entry) || Promise.resolve(false)
    }), [component.id, kind, context?.scope]);
    const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
    const active = events.enabled && (!editing || interacting === true);
    const stamp = canonical([hostState?.phase, hostState?.mode, hostState?.canWriteBusiness, hostState?.businessProjectId, hostState?.sessionId, hostState?.version, hostState?.sessionState?.generation, hostState?.sessionState?.configVersion, hostState?.sessionState?.businessDate]);
    useEffect(() => { controller.start(); return () => controller.stop(); }, [controller]);
    useEffect(() => { controller.configure(option, { sceneId: scene.target?.id || '', sourceKey, token, active, message: scene.message, host }); }, [controller, option, scene.target?.id, sourceKey, token, active, scene.message, host, stamp]);
    useEffect(() => {
        if (!context || !scene.target) return;
        return context.scope.industrialEntries.register(component.id, scene.target.id, option.interactionScope, entry => controller.acceptEntry(entry), entry => controller.canAcceptEntry(entry));
    }, [context?.scope, component.id, scene.target?.id, option.interactionScope, controller]);
    const selection = useInsightValue(scope.channel(option.interactionScope, option.dataMode === 'sample'));
    useEffect(() => {
        if (active && option.followSelection) controller.chooseSelection(selection?.selection?.entityValues || []);
    }, [controller, scope, selection, option.followSelection, option.interactionScope, active, host, selectionIdentity]);
    const bindings = useRef<ReturnType<typeof bindSceneEntitySelections> | null>(null);
    useEffect(() => {
        if (!active || option.dataMode !== 'bound' || !scene.runtime) return;
        const runtime = scene.runtime, target = scene.target?.id;
        const binding = bindSceneEntitySelections(runtime.getScene, selected => {
            const current = latest.current;
            if (current.scene.runtime !== runtime || current.scene.target?.id !== target || current.selectionIdentity !== selectionIdentity || !current.events.enabled || current.editing && !current.interacting || current.option.dataMode !== 'bound' || !current.option.followSelection) return;
            controller.chooseSelection(selected.entityRef ? [selected.entityRef] : []);
        });
        bindings.current = binding;
        return () => { if (bindings.current === binding) bindings.current = null; binding.dispose(); };
    }, [controller, active, option.dataMode, scene.runtime, scene.target?.id, selectionIdentity]);
    useControlClock(Boolean(active && scene.runtime && option.dataMode === 'bound'), 1000, () => bindings.current?.sync());
    useEffect(() => () => {
        const channel = scope.channel(option.interactionScope, option.dataMode === 'sample');
        if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null;
    }, [scope, option.interactionScope, option.dataMode, component.id]);
    return { option, controller, state, active, identity: canonical([scene.target?.id, sourceKey, token, option.dataMode]) };
}
