import { useEffect, useState } from 'react';
import { Button } from '@w3d/ui';
import type { ScreenComponent } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { usePageControlContext } from '../data/provider';

const scopeKeys = new WeakMap<object, number>();
let nextScopeKey = 0;

export function useTableSourceIdentity(component: ScreenComponent, dataState?: ScreenRendererProps['dataState']) {
    const scope = usePageControlContext()?.scope;
    let scopeKey = scope ? scopeKeys.get(scope) : 0;
    if (scope && scopeKey === undefined) {
        scopeKey = ++nextScopeKey;
        scopeKeys.set(scope, scopeKey);
    }
    return JSON.stringify([scopeKey, component.id, component.option.dataMode, component.option.tableSourcePaused, component.request, dataState?.requestIdentity]);
}

export function useTableSourceDataset(component: ScreenComponent, dataState?: ScreenRendererProps['dataState']) {
    const mode = component.option.dataMode, input = component.option.dataset, pending = mode === 'pending';
    const identity = useTableSourceIdentity(component, dataState);
    const ready = !pending && !dataState?.loading && !dataState?.error;
    const [last, setLast] = useState(() => ({ identity, dataset: ready ? input : null, ready }));
    useEffect(() => {
        if (ready) setLast(previous => previous.ready && previous.identity === identity && previous.dataset === input ? previous : { identity, dataset: input, ready: true });
    }, [ready, identity, input]);
    const retained = Boolean(!pending && dataState?.error && last.ready && last.identity === identity);
    return { dataset: pending ? null : dataState?.error ? retained ? last.dataset : null : input, retained, identity };
}

export function TableSourceStatus({ dataState, mode, hasData, visibleData = hasData, interactive, retained = false, emptyText = '暂无数据', className = '' }: {
    dataState?: ScreenRendererProps['dataState']; mode: unknown; hasData: boolean; visibleData?: boolean; interactive: boolean; retained?: boolean; emptyText?: string; className?: string;
}) {
    const error = dataState?.error;
    let message = '';
    if (error) message = (retained && hasData ? '数据加载失败，保留上次数据：' : '数据加载失败：') + error;
    else if (dataState?.loading) message = hasData ? '正在刷新数据…' : '正在加载数据…';
    else if (mode === 'pending') message = '待接入数据';
    else if (mode === 'sample') message = visibleData ? '示例数据' : '示例数据 · ' + emptyText;
    else if (!visibleData) message = emptyText;
    if (!message) return null;
    return <p className={'screen-table-source-status' + (className ? ' ' + className : '')} role={error ? 'alert' : 'status'}>{message}{error && dataState?.refresh && interactive && <> <Button data-runtime-control size="sm" onClick={() => dataState.refresh?.()}>重试</Button></>}</p>;
}
