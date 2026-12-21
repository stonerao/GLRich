import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { readToken } from '../../../../../../api/client';
import { usePageControlContext, useComponentEvent } from '../../../../data/provider';
import { useControlClock, usePageVisibility } from '../../../../controls/clock';
import { useVideoScene } from '../../../../monitor/video/scene';
import type { ScreenRendererProps } from '../../../../types';
import type { PageRuntimeOverlays } from '../../../../runtime/overlays';
import { option as defaults } from './defaults';
import { SceneFeedBinding } from './runtime';
import { emptyFeed, feedMessage, type FeedState, type SceneViewOption } from './model';

export function useSceneFeed({ component, editing, interacting }: ScreenRendererProps) {
    const context = usePageControlContext(), events = useComponentEvent(component), viewport = useRef<HTMLDivElement>(null);
    const output = useRef<ReturnType<PageRuntimeOverlays['createOwner']> | null>(null);
    const publishOutput = (state: FeedState | null) => {
        const owner = output.current;
        owner?.batch(() => { owner.set(component.id, 'option', 'hasFrame', state?.hasFrame === true); owner.set(component.id, 'option', 'currentSubject', state?.subjectId ?? null); });
    };
    const option = { ...defaults, ...component.option } as SceneViewOption, scene = useVideoScene(option.sceneRef), runtime = scene.runtime;
    const token = readToken(), visible = usePageVisibility(), enabled = option.dataMode === 'bound' && Boolean(runtime);
    const identity = JSON.stringify([component.id, scene.target?.id, scene.target?.option.projectSource, scene.target?.option.projectData, option.dataMode, option.viewRef, token, context?.identity]);
    const latest = useRef({ identity, runtime, events, editing, scope: context?.scope, publishOutput }); latest.current = { identity, runtime, events, editing, scope: context?.scope, publishOutput };
    const binding = useMemo(() => new SceneFeedBinding({
        viewRef: option.viewRef, getScene: () => runtime?.getScene(), getElement: () => viewport.current,
        isCurrent: () => enabled && latest.current.identity === identity && latest.current.runtime === runtime && latest.current.scope === context?.scope && readToken() === token,
        onSubject: state => { const current = latest.current; current.publishOutput(state); if (!current.editing && current.events.enabled) void current.events.emit('dataChange', { value: state.subjectId ?? '', viewRef: state.viewRef, data: { ...state }, componentId: component.id }); }
    }), [component.id, context?.scope, identity, runtime, enabled]);
    const snapshot = useSyncExternalStore(binding.subscribe, binding.getSnapshot, binding.getSnapshot), state = enabled ? snapshot : emptyFeed();
    useEffect(() => {
        const owner = context?.scope.overlays.createOwner(); output.current = owner || null;
        return () => { output.current = null; owner?.dispose(); };
    }, [context?.scope, component.id]);
    // 页面先在 layout effect 同步作者文档，再发布新插入组件的运行输出。
    useEffect(() => { publishOutput(state.status); }, [context?.scope, context?.document, component.id, state.status]);
    useEffect(() => { if (enabled) binding.start(); return () => binding.dispose(); }, [binding, enabled]);
    useEffect(() => { if (visible) binding.refresh(); }, [binding, visible]);
    // 仅发现服务替换；480×300 取样、限帧和合成由现有 Scene 渲染循环负责。
    useControlClock(enabled && visible, 1000, () => binding.refresh());
    const active = events.enabled && (!editing || interacting === true);
    const choose = (viewRef: string) => { if (active) context?.scope.events.updateOption(component.id, { viewRef }); };
    const sceneMessage = scene.message || (!runtime ? '等待三维场景运行时' : '');
    return { option, state, viewport, active, choose, refresh: () => binding.refresh(true), message: state.error || state.status?.diagnostic || feedMessage(option.dataMode, state, sceneMessage) };
}
