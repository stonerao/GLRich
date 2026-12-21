import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { useComponentRuntime } from '../../data/provider';
import { isCustomComponent } from '../../custom/identity';

export function ComponentLifecycle({ component, children }: { component: ScreenComponent; children: ReactNode }) {
    const page = useComponentRuntime()!, runtime = page.scope.events;
    const enabled = page.eventsEnabled && !page.session, id = component.id;
    const signature = JSON.stringify(record(component.events).advancedEvents);
    const [scopeId] = useState(() => 'data-mogl-script-' + crypto.randomUUID());
    const host = useRef<HTMLDivElement>(null);
    const lease = useRef<{ owner: object; signal: AbortSignal; runtime: ReturnType<typeof runtime.acquireInstance> } | null>(null);
    const [ready, setReady] = useState<{ owner: object; id: string; signature: string | undefined } | null>(null);

    useLayoutEffect(() => {
        if (!enabled) return;
        const lifetime = new AbortController(), owner = {};
        const element = () => {
            const element = host.current?.firstElementChild as HTMLElement | null;
            if (!element) return undefined;
            element.setAttribute(scopeId, '');
            element.querySelectorAll('.dv-scroll-board').forEach(node => node.setAttribute(scopeId, ''));
            return element;
        };
        const instance = runtime.acquireInstance(id, {
            element,
            chart: echarts => {
                const chart = element()?.querySelector<HTMLElement>('.screen-chart');
                return chart ? echarts.getInstanceByDom(chart) : undefined;
            },
            scopeId
        }, lifetime.signal);
        lease.current = { owner, signal: lifetime.signal, runtime: instance };
        // 先取消 StrictMode 的模拟挂载，再运行渲染前脚本并挂载真实 Renderer。
        queueMicrotask(() => {
            if (lifetime.signal.aborted) return;
            void instance.run('vnodeBeforeMount', () => setReady({ owner, id, signature }));
        });
        return () => {
            lifetime.abort(); instance.dispose();
            if (lease.current?.owner === owner) lease.current = null;
        };
    }, [runtime, id, signature, scopeId, enabled]);

    useEffect(() => {
        const current = lease.current;
        if (!enabled || !ready || current?.owner !== ready.owner) return;
        let disposed = false;
        queueMicrotask(() => {
            if (disposed || current.signal.aborted) return;
            void current.runtime.run('vnodeMounted');
            const custom = isCustomComponent(component.key || component.chartConfig?.key);
            const componentKey = custom ? component.chartConfig?.chartKey || component.key || '' : component.key || component.chartConfig?.chartKey || '';
            void runtime.emit(id, 'mounted', { type: 'mounted', componentKey, timestamp: Date.now() }, current.signal, custom ? { notifyObservers: false } : undefined);
        });
        return () => { disposed = true; };
    }, [runtime, id, ready, enabled]);

    const render = !enabled || ready?.id === id && ready.signature === signature && ready.owner === lease.current?.owner;
    return <div ref={host} style={{ display: 'contents' }}>{render ? children : null}</div>;
}
