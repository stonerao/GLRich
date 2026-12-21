import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { usePageControlContext } from '../data/provider';
import { useRenderStatus } from '../runtime/health';
import { setRuntimeVariable } from '../variables/runtime';
import { usePageAssetScope } from '../../../api/assets/provider';
import type { PageRuntimeOverlays } from '../runtime/overlays';
import { customEventEnvelope } from './protocol';
import { registerCustomFrameCapture } from './captureHost';
import { useCustomFrameTheme } from './theme';
import { useCustomImageBridge } from './imageBridge';
import { customOptionWithDefaults } from './capabilities';
import './style.css';

const triggers = new Set(['click', 'dblclick', 'mouseenter', 'mouseleave', 'mounted', 'onMounted', 'dataChange']);
export function CustomComponentRenderer(props: ScreenRendererProps) {
    const { component } = props, context = usePageControlContext(), assetScope = usePageAssetScope(), iframe = useRef<HTMLIFrameElement>(null), [frame, setFrame] = useState<{ source: string; channel: string; scope?: object; assetScope: typeof assetScope; id: string; code: string } | null>(null), [failure, setFailure] = useState<{ message: string; scope?: object; assetScope: typeof assetScope; id: string; code: string } | null>(null), [retry, setRetry] = useState(0), mounted = useRef(false);
    const owner = useRef<ReturnType<PageRuntimeOverlays['createOwner']> | null>(null), lastDataEvent = useRef<{ scope: object; key: string } | null>(null), registryMounted = useRef<{ scope: object; id: string } | null>(null), ready = useRef(false), latest = useRef({ props, context, assetScope }); latest.current = { props, context, assetScope };
    const postTheme = useCustomFrameTheme(iframe, frame?.channel);
    useCustomImageBridge(iframe, frame && frame.scope === context?.scope && frame.assetScope === assetScope ? frame.channel : undefined, assetScope);
    const option = component.option, sourceKey = JSON.stringify([option.template, option.script, option.style, option.manifest]), dataKey = JSON.stringify(option.dataset);
    const setError = (message: string) => setFailure(message ? { message, scope: context?.scope, assetScope, id: component.id, code: sourceKey } : null);
    const error = failure && failure.scope === context?.scope && failure.assetScope === assetScope && failure.id === component.id && failure.code === sourceKey ? failure.message : '';
    const packet = () => {
        const { props, context } = latest.current, option = props.component.option, value = Object.hasOwn(option, 'currentValue') ? option.currentValue : option.dataset;
        const variables = Object.fromEntries((context?.scope.variables.runtime.list('page') || []).map(variable => [variable.ref.name, variable.value]));
        return { data: value, dataset: value, option: customOptionWithDefaults({ ...option, dataset: value }), manifest: option.manifest || {}, value, variables };
    };
    const ownsFrame = () => frame?.scope === latest.current.context?.scope && frame?.assetScope === latest.current.assetScope && frame?.id === latest.current.props.component.id && frame?.code === JSON.stringify([latest.current.props.component.option.template, latest.current.props.component.option.script, latest.current.props.component.option.style, latest.current.props.component.option.manifest]);
    const post = () => { if (frame && ownsFrame()) iframe.current?.contentWindow?.postMessage({ type: 'glrich-custom-update', channel: frame.channel, ...packet() }, '*'); };
    useEffect(() => {
        const current = !props.previewing ? context?.scope.overlays.createOwner() : undefined; owner.current = current || null;
        return () => { owner.current = null; current?.dispose(); };
    }, [context?.scope, component.id, props.previewing]);
    useEffect(() => { owner.current?.set(component.id, 'option', 'currentValue', props.dataState?.error ? null : component.option.dataset); }, [context?.scope, component.id, dataKey, props.dataState?.updatedAt, props.dataState?.requestIdentity, props.dataState?.error]);
    useEffect(() => {
        let cancelled = false; const channel = crypto.randomUUID(); mounted.current = false; ready.current = false; setError(''); setFrame(null);
        void import('./source').then(async module => cancelled ? null : { source: await module.customFrameDocument(latest.current.props.component.option, channel, packet()), channel, scope: context?.scope, assetScope, id: component.id, code: sourceKey }).then(next => { if (!cancelled && next) setFrame(next); }).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : '自定义组件加载失败'); });
        return () => { cancelled = true; };
    }, [context?.scope, assetScope, component.id, sourceKey, retry]);
    useEffect(() => {
        if (!frame) return;
        const listener = (event: MessageEvent) => {
            if (event.source !== iframe.current?.contentWindow || event.data?.channel !== frame.channel || !ownsFrame()) return;
            const message = record(event.data), current = latest.current, component = current.props.component, scope = current.context?.scope;
            const emit = (key: string, data: unknown) => {
                const declared = (Array.isArray(record(component.option.manifest).events) ? record(component.option.manifest).events as unknown[] : []).some(value => record(value).key === key);
                if (!triggers.has(key) && !declared) return;
                void scope?.events.emit(component.id, key, customEventEnvelope(component, data));
            };
            const enabled = !current.props.previewing && current.context?.eventsEnabled && (!current.props.editing || current.props.interacting);
            if (message.type === 'glrich-custom-ready') {
                ready.current = true; setError(''); post();
                if (!mounted.current) {
                    mounted.current = true;
                    if (scope && (registryMounted.current?.scope !== scope || registryMounted.current.id !== component.id)) {
                        registryMounted.current = { scope, id: component.id };
                        if (enabled) emit('mounted', { type: 'mounted' });
                    }
                    if (enabled) emit('onMounted', {});
                }
                return;
            }
            if (message.type === 'glrich-custom-rendered') { ready.current = true; setError(''); return; }
            if (message.type === 'glrich-custom-error') { ready.current = false; setError(String(message.message || '自定义组件运行失败')); return; }
            if (!enabled || !scope) return;
            try {
                if (message.type === 'glrich-custom-event' && typeof message.eventKey === 'string') emit(message.eventKey, message.payload);
                if (message.type === 'glrich-custom-set-value') { owner.current?.set(component.id, 'option', 'currentValue', message.value); emit('dataChange', { type: 'dataChange', value: message.value, source: 'customComponentSetValue' }); }
                if (message.type === 'glrich-custom-set-variable' && typeof message.name === 'string') setRuntimeVariable(scope.variables.runtime, message.name, message.value, 'custom-component');
                if (message.type === 'glrich-custom-refresh-data') current.props.dataState?.refresh?.();
            } catch (reason) { setError(reason instanceof Error ? reason.message : '组件消息处理失败'); }
        };
        window.addEventListener('message', listener); return () => window.removeEventListener('message', listener);
    }, [frame]);
    useEffect(() => {
        if (!frame || !iframe.current) return;
        return registerCustomFrameCapture(iframe.current, frame.channel, () => ready.current && ownsFrame());
    }, [frame]);
    const packetKey = JSON.stringify(packet());
    useEffect(post, [frame, packetKey]);
    useEffect(() => {
        if (!props.dataState?.remote || props.dataState.loading || props.dataState.error || !context?.eventsEnabled || props.previewing || props.editing && !props.interacting) return;
        const scope = context.scope, key = JSON.stringify([component.id, props.dataState.requestIdentity, props.dataState.updatedAt, dataKey]);
        if (lastDataEvent.current?.scope === scope && lastDataEvent.current.key === key) return;
        let cancelled = false; queueMicrotask(() => { if (cancelled) return; lastDataEvent.current = { scope, key }; void scope.events.emit(component.id, 'dataChange', customEventEnvelope(component, { type: 'dataChange', value: component.option.dataset, source: 'customComponentDataFetch' })); });
        return () => { cancelled = true; };
    }, [context?.scope, context?.eventsEnabled, component.id, dataKey, props.dataState?.remote, props.dataState?.loading, props.dataState?.error, props.dataState?.requestIdentity, props.dataState?.updatedAt, props.previewing, props.editing, props.interacting]);
    const style: CSSProperties = { backgroundColor: String(option.backgroundColor ?? 'transparent'), border: Number(option.borderWidth || 0) + 'px solid ' + String(option.borderColor || 'transparent'), borderRadius: Number(option.borderRadius || 0), padding: Number(option.paddingY || 0) + 'px ' + Number(option.paddingX || 0) + 'px' };
    const activeFrame = frame && ownsFrame() ? frame : null, runtimeError = error || props.dataState?.error || ''; useRenderStatus(runtimeError, !activeFrame);
    return <div className="screen-custom-component" style={style}>{activeFrame && <iframe key={activeFrame.channel} ref={iframe} title={String(option.componentName || '自定义组件')} sandbox="allow-scripts" srcDoc={activeFrame.source} onLoad={() => { post(); postTheme(); }} className="screen-custom-frame" style={{ pointerEvents: props.editing && !props.interacting && !props.previewing ? 'none' : 'auto' }} />}{runtimeError && <div className="screen-custom-error" role="status">{runtimeError}<Button size="sm" onClick={() => setRetry(value => value + 1)}>重新加载</Button></div>}</div>;
}
