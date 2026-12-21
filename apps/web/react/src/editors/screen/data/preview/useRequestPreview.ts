import { useEffect, useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { usePageControlContext, useRequestPreviewLoader } from '../provider';
import { resolvePondRequest } from '../request';
import { responseDataset } from '../response';
import { analysisModelMode } from '../model/analysis-fields';
import type { DataResponse } from '../runtime';

export function useRequestPreview(component: ScreenComponent) {
    const context = usePageControlContext(), load = useRequestPreviewLoader(), scope = context?.scope;
    const request = { ...record(component.request) }; delete request.dataTransformConfig;
    const global = record(context?.document.requestGlobalConfig), token = readToken();
    const key = JSON.stringify([component.id, analysisModelMode(component), request, global, context?.context.pageParams, context?.location, scope?.variables.getSnapshot().version, scope?.events.getSnapshot().version, token]);
    const latest = useRef({ key, scope }); latest.current = { key, scope };
    const active = useRef<{ key: string; scope: typeof scope; controller: AbortController } | null>(null);
    const [state, setState] = useState<{ key: string; scope: typeof scope; loading: boolean; result: DataResponse | null; error: string }>({ key, scope, loading: false, result: null, error: '' });
    useEffect(() => () => {
        if (active.current?.key === key && active.current.scope === scope) { active.current.controller.abort(); active.current = null; }
    }, [key, scope]);
    const cancel = () => {
        active.current?.controller.abort(); active.current = null;
        setState({ key, scope, loading: false, result: null, error: '' });
    };
    const send = async () => {
        active.current?.controller.abort();
        const run = { key, scope, controller: new AbortController() }; active.current = run;
        const current = () => active.current === run && !run.controller.signal.aborted && latest.current.key === key && latest.current.scope === scope && readToken() === token;
        setState({ key, scope, loading: true, result: null, error: '' });
        try {
            const result = await load(component, run.controller.signal);
            if (current()) {
                setState({ key, scope, loading: false, result, error: '' });
                return { result };
            }
        } catch (reason) {
            if (current()) {
                const error = reason instanceof Error ? reason.message : '请求失败';
                setState({ key, scope, loading: false, result: null, error });
                return { error };
            }
        } finally { if (active.current === run) active.current = null; }
    };
    const visible = state.key === key && state.scope === scope, result = visible ? state.result : null;
    const remember = (sample: DataResponse) => setState({ key, scope, loading: false, result: sample, error: '' });
    let dataset: unknown, error = visible ? state.error : '';
    try { if (result) dataset = responseDataset(component, resolvePondRequest(record(component.request), global), result); }
    catch (reason) { error = reason instanceof Error ? reason.message : '数据整理失败'; }
    return { key, result, dataset, error, loading: visible && state.loading, send, cancel, remember };
}
