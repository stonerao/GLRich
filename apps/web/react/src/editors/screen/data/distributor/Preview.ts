import { useEffect, useMemo, useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { componentVariableProjection } from '../../variables/bindings';
import { pageRuntimeLocation } from '../../canvas/query';
import { createDataRequestPlan, resolvePondRequest } from '../request';
import { responseDataset } from '../response';
import type { DataResponse } from '../runtime';
import { useComponentPreview, useComponentSource, usePageControlContext, useRequestDependencies } from '../provider';
import { readToken } from '../../../../api/client';
import { readAccessCookies } from '../../../../api/data-access-parameters';
import { standaloneExportPayload } from '../../../../runtime/export-payload';

function requestIdentity(component: ScreenComponent) {
    const request = { ...record(component.request) }; delete request.dataTransformConfig;
    return request;
}

export function useDistributorPreview(component: ScreenComponent, base: ScreenComponent) {
    const context = usePageControlContext(), scope = context?.scope, cached = useComponentPreview(component), cachedSource = useComponentSource(base), stagedSource = useComponentSource(component);
    const actor = useRef(readToken()).current, token = readToken(), global = record(context?.document.requestGlobalConfig);
    let leaf = record(component.request);
    try { leaf = resolvePondRequest(leaf, global); } catch { /* 待读取时显示配置错误。 */ }
    const dependencies = useRequestDependencies(leaf, scope);
    const environment = JSON.stringify([global, context?.context.pageParams, context?.location, scope?.variables.getSnapshot().version, scope?.events.getSnapshot().version, dependencies, context?.identity, token]);
    const key = JSON.stringify([component.id, requestIdentity(component), environment]);
    const initial = useRef({ environment, scope }), latest = useRef({ key, scope }); latest.current = { key, scope };
    const active = useRef<{ key: string; scope: typeof scope; controller: AbortController } | null>(null);
    const [identityChanged, setIdentityChanged] = useState(false);
    const [state, setState] = useState<{ key: string; scope: typeof scope; loading: boolean; result: DataResponse | null; error: string }>({ key, scope, loading: false, result: null, error: '' });
    useEffect(() => () => {
        if (active.current?.key === key && active.current.scope === scope) { active.current.controller.abort(); active.current = null; }
    }, [key, scope]);
    useEffect(() => {
        const change = (event: StorageEvent) => {
            if ((event.key === 'GO_ACCESS_TOKEN' || event.key === null) && readToken() !== actor) {
                active.current?.controller.abort(); active.current = null; setIdentityChanged(true);
            }
        };
        window.addEventListener('storage', change);
        return () => window.removeEventListener('storage', change);
    }, [actor]);
    const invalidIdentity = identityChanged || token !== actor;
    const refresh = async () => {
        if (invalidIdentity || readToken() !== actor) { setIdentityChanged(true); return; }
        active.current?.controller.abort();
        const run = { key, scope, controller: new AbortController() }; active.current = run;
        const current = () => active.current === run && !run.controller.signal.aborted && latest.current.key === key && latest.current.scope === scope;
        setState({ key, scope, loading: true, result: null, error: '' });
        try {
            if (!context) throw Error('当前页面数据上下文不可用');
            if (context.requestError || context.error) throw Error(context.requestError || context.error);
            const projected = componentVariableProjection(component, context.context);
            const plan = createDataRequestPlan(projected, { document: context.scope.events.project(context.document), context: context.context, get location() { return pageRuntimeLocation(context.location); }, storage: name => localStorage.getItem(name), get cookies() { return readAccessCookies(); }, identity: context.identity, outputs: context.scope.outputs, apiBaseUrl: standaloneExportPayload()?.apiBaseUrl });
            const result = plan && Number(record(component.request).requestDataType) === 5 && context.projectRequests
                ? await context.projectRequests.request(plan, run.controller.signal) : plan ? await plan.load(run.controller.signal) : null;
            if (readToken() !== actor) { if (current()) setIdentityChanged(true); return; }
            if (current()) setState({ key, scope, loading: false, result, error: '' });
        } catch (reason) {
            if (readToken() !== actor) { if (current()) setIdentityChanged(true); }
            else if (current()) setState({ key, scope, loading: false, result: null, error: reason instanceof Error ? reason.message : '读取预览失败' });
        } finally { if (active.current === run) active.current = null; }
    };
    const visible = state.key === key && state.scope === scope, error = visible ? state.error : '';
    const cachedMatches = initial.current.scope === scope && initial.current.environment === environment && JSON.stringify(requestIdentity(base)) === JSON.stringify(requestIdentity(component));
    const raw = visible && state.result ? state.result : !error && cachedMatches && cachedSource.available ? cachedSource : null;
    const preview = useMemo(() => {
        if (invalidIdentity) return { available: false, dataset: undefined, error: '登录身份已变化，请重新打开设置' };
        if (error) return { available: false, dataset: undefined, error };
        if (!cached.remote) return { available: cached.available, dataset: cached.component.option.dataset, error: '' };
        if (!raw || !context) return { available: false, dataset: undefined, error: '' };
        try {
            const current = componentVariableProjection(component, context.context), leaf = resolvePondRequest(record(current.request), global);
            return { available: true, dataset: responseDataset(current, leaf, raw), error: '' };
        } catch (reason) { return { available: false, dataset: undefined, error: reason instanceof Error ? reason.message : '数据整理失败' }; }
    }, [invalidIdentity, error, cached.remote, cached.available, cached.component.option.dataset, raw?.data, raw?.response, context, base, component.option, component.request, component.filter, component.variableBindings, global]);
    const source = cached.remote ? raw : stagedSource.available ? stagedSource : null;
    return { ...preview, source: invalidIdentity ? undefined : source || undefined, loading: !invalidIdentity && visible && state.loading, identityChanged: invalidIdentity, refresh };
}
