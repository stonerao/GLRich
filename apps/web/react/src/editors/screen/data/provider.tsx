import {
    createContext,
    use,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ReactNode
} from 'react';
import {
    inputValueKey,
    projectDataSources,
    isCanonicalModelDataset,
    readInputValue,
    record,
    type DataRecord,
    type ScreenComponent,
    type ScreenDocument,
    type ScreenSession
} from '@w3d/screen-core';
import type { ResolveContext } from '@w3d/variables';
import { applyComponentDataTransform } from '@w3d/screen-core/data';
import { FeedbackScope, useToast } from '@w3d/ui';
import type { AssetIdentity } from '../../../api/assets/access';
import { readToken } from '../../../api/client';
import type { AccessResult } from '../../../api/data-access';
import { readAccessCookies } from '../../../api/data-access-parameters';
import { standaloneExportPayload } from '../../../runtime/export-payload';
import { createPageDataRuntime, type DataRequestPlan } from './runtime';
import { createDataRequestPlan, dataAccessParameters, dataIdentityChanged, resolvePondRequest, sourceMode } from './request';
import { responseDataset } from './response';
import { createHybridPartialProjection } from './hybrid-partials';
import { radioDataset } from '../controls/radio-data';
import { treeDataset } from '../controls/tree-data';
import { selectSourceDataset } from '../controls/selectSource';
import { projectTimelineDataset } from '../controls/timeline/model';
import { datasetModePatch, suspendsComponentRequest } from './mode';
import { createPageVariables } from '../variables/runtime';
import { canvasVariableProjection, componentVariableProjection } from '../variables/bindings';
import { shareRuntime } from '../runtime/scripts/clone';
import { createPageEvents, type ComponentEventOptions } from '../runtime/events';
import { createVideoWallRegistry } from '../monitor/video/runtime';
import { createNativeWorkspaceRegistry } from '../industrial/nativeControls';
import { createIndustrialEntryRegistry } from '../industrial/entry';
import { createIndustrialWorkbenchRegistry } from '../industrial/workspace/registry';
import { createIndustrialRuntimeRegistry } from '../../../features/agent/industrial/runtime';
import { createPageRuntimeOverlays } from '../runtime/overlays';
import { pageParameterValues, pageRuntimeLocation, readPageParameter } from '../canvas/query';
import { analysisQueryComponentKind } from '../charts/analysis/query/model';
import { dataNavigationLocation, usePageNavigation } from '../controls/navigation/Context';
import { availableSubroutes, previewParameterLocation, scopedRouteSearch } from '../subroutes/model';
import { resolveNavigationTarget } from '../controls/navigation/model';

function createDataScope(document: ScreenDocument, actor: string | null) {
    const runtime = createPageDataRuntime(),
        outputs: DataRecord = {},
        listeners = new Map<string, Set<() => void>>(),
        requestIdentities = new Map<string, string>();
    const overlays = createPageRuntimeOverlays(document),
        variables = createPageVariables(document.editCanvasConfig.variables);
    const events = createPageEvents(document, variables.runtime, (input) => overlays.project(input));
    const videoWalls = createVideoWallRegistry(),
        nativeWorkspace = createNativeWorkspaceRegistry(),
        industrialEntries = createIndustrialEntryRegistry();
    const industrialWorkbenches = createIndustrialWorkbenchRegistry(),
        industrialAgent = createIndustrialRuntimeRegistry(industrialWorkbenches);
    const notify = (id: string) => {
        for (const listener of listeners.get(id) || []) listener();
    };
    return {
        actor,
        runtime,
        outputs,
        variables,
        events,
        overlays,
        videoWalls,
        nativeWorkspace,
        industrialEntries,
        industrialWorkbenches,
        industrialAgent,
        subscribe(ids: string[], listener: () => void) {
            for (const id of ids) {
                if (!listeners.has(id)) listeners.set(id, new Set());
                listeners.get(id)!.add(listener);
            }
            return () => {
                for (const id of ids) {
                    const list = listeners.get(id);
                    list?.delete(listener);
                    if (!list?.size) listeners.delete(id);
                }
            };
        },
        publish(id: string, value: unknown, requestIdentity?: string) {
            const previous = record(outputs[id]), next = record(value);
            if (JSON.stringify(outputs[id]) === JSON.stringify(value) &&
                isCanonicalModelDataset(previous.dataset) === isCanonicalModelDataset(next.dataset) &&
                isCanonicalModelDataset(previous.data) === isCanonicalModelDataset(next.data) &&
                requestIdentities.get(id) === requestIdentity) return;
            if (value === undefined) delete outputs[id];
            else outputs[id] = value;
            if (value !== undefined && requestIdentity !== undefined) requestIdentities.set(id, requestIdentity);
            else requestIdentities.delete(id);
            notify(id);
        },
        isCurrentRequest(id: string, requestIdentity: string) { return requestIdentities.get(id) === requestIdentity; },
        dispose() {
            industrialAgent.dispose();
            industrialWorkbenches.dispose();
            overlays.dispose();
            runtime.dispose();
            variables.dispose();
            events.dispose();
            videoWalls.dispose();
            nativeWorkspace.dispose();
            industrialEntries.dispose();
            requestIdentities.clear();
            for (const id of Object.keys(outputs)) {
                delete outputs[id];
                notify(id);
            }
        }
    };
}
interface DataContextValue {
    scope: ReturnType<typeof createDataScope>;
    document: ScreenDocument;
    identity?: AssetIdentity;
    owner?: object;
    session?: ScreenSession;
    originalDocument: ScreenDocument;
    projectRequests?: ReturnType<typeof createPageDataRuntime>;
    location?: string;
    context: ResolveContext;
    error: string;
    requestError: string;
    eventsEnabled: boolean;
    savedDataMode: boolean;
}
const DataContext = createContext<DataContextValue | null>(null);
type ComponentRuntime = Omit<DataContextValue, 'document' | 'originalDocument'>;
const ComponentRuntimeContext = createContext<ComponentRuntime | null>(null);
export const useComponentRuntime = () => useContext(ComponentRuntimeContext);

function requestEnvironment(context: DataContextValue, screen: ScreenDocument = context.document) {
    return {
        document: context.scope.events.project(screen),
        context: context.context,
        get location() { return pageRuntimeLocation(context.location); },
        storage: (key: string) => window.localStorage.getItem(key),
        get cookies() { return readAccessCookies(); },
        identity: context.identity,
        ownerToken: context.scope.actor,
        outputs: context.scope.outputs,
        apiBaseUrl: standaloneExportPayload()?.apiBaseUrl,
        keepLastResult: Boolean(standaloneExportPayload()?.desktop)
    };
}

function prepareDataRequest(context: DataContextValue | null, component: ScreenComponent, screen?: ScreenDocument) {
        if (!context) throw Error('页面数据运行时尚未就绪');
        if (context.savedDataMode) throw Error('当前为保存数据预览');
        if (context.requestError || context.error) throw Error(context.requestError || context.error);
        const plan = createDataRequestPlan(component, requestEnvironment(context, screen));
        if (!plan) throw Error('静态数据无需发送请求');
        return { plan, runtime: sourceMode(component.request) === 5 && context.projectRequests ? context.projectRequests : context.scope.runtime };
}

export function useRequestPreviewLoader() {
    const context = useContext(DataContext);
    return async (component: ScreenComponent, signal: AbortSignal) => {
        const { plan, runtime } = prepareDataRequest(context, component);
        return sourceMode(component.request) === 5 ? runtime.request(plan, signal) : plan.load(signal);
    };
}

export function useSharedRequestPlanner() {
    const context = useContext(DataContext);
    return (component: ScreenComponent, screen: ScreenDocument) => {
        const { plan, runtime } = prepareDataRequest(context, component, screen);
        return (signal: AbortSignal) => runtime.request(plan, signal);
    };
}

export function useAccessParameterContext(config: DataRecord, component?: ScreenComponent) {
    const context = useContext(DataContext), scope = context?.scope, token = readToken();
    useRequestDependencies({ dataAccessConfig: config }, scope);
    const owner = useMemo(() => ({ scope, token }), [scope, token]);
    let parameters: DataRecord = {}, error = '';
    try {
        if (!context) throw Error('页面数据运行时尚未就绪');
        if (context.requestError || context.error) throw Error(context.requestError || context.error);
        parameters = dataAccessParameters(config, requestEnvironment(context));
    } catch (reason) { error = reason instanceof Error ? reason.message : '读取接入参数失败'; }
    const loadOptions = async (code: string, parameters: DataRecord, signal: AbortSignal): Promise<AccessResult> => {
        if (!context || error) throw Error(error || '页面数据运行时尚未就绪');
        if (context.savedDataMode) throw Error('当前为保存数据预览');
        if (readToken() !== token) throw Error('请求身份已变化');
        const plan = createDataRequestPlan({ id: component?.id || '', request: { requestDataType: 4, requestInterval: 0, dataAccessConfig: { accessCode: code, parameters } } }, requestEnvironment(context))!;
        const result = await plan.load(signal);
        if (signal.aborted || readToken() !== token) throw Error('候选请求已失效');
        return { ...record(result.response), data: result.data };
    };
    return { parameters, error, owner, loadOptions };
}

interface PageDataProviderProps {
    children: ReactNode;
    document: ScreenDocument;
    identity?: AssetIdentity;
    actor?: string;
    owner?: object;
    session?: ScreenSession;
    eventsEnabled?: boolean;
    savedDataMode?: boolean;
    runtimeLocation?: string;
}
export function PageDataProvider(props: PageDataProviderProps) {
    const parent = useContext(DataContext), navigation = usePageNavigation();
    const location = props.runtimeLocation ?? dataNavigationLocation(navigation);
    return parent?.originalDocument === props.document &&
        parent.identity === props.identity &&
        parent.owner === props.owner &&
        parent.session === props.session &&
        parent.location === location &&
        (props.actor === undefined || parent.scope.actor === props.actor) &&
        parent.eventsEnabled === (props.eventsEnabled ?? true) &&
        parent.savedDataMode === (props.savedDataMode ?? false) ? (
        props.children
    ) : (
        <FeedbackScope><OwnedPageDataProvider {...props} /></FeedbackScope>
    );
}
function OwnedPageDataProvider({
    children,
    document: originalDocument,
    identity,
    actor,
    owner,
    session,
    eventsEnabled = true,
    savedDataMode = false,
    runtimeLocation
}: PageDataProviderProps) {
    const navigation = usePageNavigation(), feedback = useToast();
    const catalog = session ? navigation?.project.projectDataSources : undefined;
    const screen = useMemo(() => {
        if (!catalog?.length) return originalDocument;
        const global = originalDocument.requestGlobalConfig;
        const sources = new Map([...projectDataSources(global), ...catalog].map(source => [source.id, source]));
        return { ...originalDocument, requestGlobalConfig: { ...global, projectDataSources: [...sources.values()] } };
    }, [originalDocument, catalog]);
    const location = runtimeLocation ?? dataNavigationLocation(navigation);
    const shareCode = identity?.shareCode,
        shareToken = identity?.shareToken,
        contextKey = identity?.contextKey;
    const scope = useMemo(() => createDataScope(screen, shareCode ? null : (actor ?? readToken())), [owner, shareCode, shareToken, contextKey, actor]);
    const [observedIdentity, setObservedIdentity] = useState<{ scope: typeof scope; changed: boolean }>({ scope, changed: false });
    const identityChanged = scope.actor !== null && (scope.actor !== readToken() || (observedIdentity.scope === scope && observedIdentity.changed));
    const variables = screen.editCanvasConfig.variables;
    const url = typeof window === 'undefined' ? null : pageRuntimeLocation(location);
    const search = url && navigation?.parameterScope
        ? scopedRouteSearch(previewParameterLocation(url.href, navigation.project.pages || []).search, navigation.parameterScope)
        : url?.search || '';
    const pageParams = useMemo(
        () => pageParameterValues(screen.editCanvasConfig.pageParams, search),
        [screen.editCanvasConfig.pageParams, search]
    );
    const variableState = useSyncExternalStore(scope.variables.subscribe, scope.variables.getSnapshot);
    const eventState = useSyncExternalStore(scope.events.subscribe, scope.events.getSnapshot);
    const overlayState = useSyncExternalStore(scope.overlays.subscribe, scope.overlays.getSnapshot);
    useLayoutEffect(() => scope.events.acquireFeedback(feedback), [scope, feedback]);
    useLayoutEffect(() => {
        scope.variables.definitions(variables);
    }, [scope, variables]);
    useLayoutEffect(() => {
        scope.events.source(screen);
        scope.overlays.source(screen);
        scope.events.activate(eventsEnabled);
    }, [scope, screen, eventsEnabled]);
    useLayoutEffect(() => {
        scope.events.configurePageParameters(pageParams, navigation?.parameterScope ? search : undefined);
    }, [scope, pageParams, search, navigation?.parameterScope]);
    useLayoutEffect(() => {
        scope.events.configureNavigation(
            navigation
                ? async (target, params) => {
                      const resolved = resolveNavigationTarget(
                          target,
                          navigation.project.pages || [],
                          navigation.href,
                          navigation.location || window.location.href
                      );
                      if (!resolved.pageUid) throw Error('蓝图跳转目标不是当前工程页面');
                      if (navigation.parameterScope && (params || target === resolved.pageUid)) {
                          return navigation.switchPage(resolved.pageUid, navigation.href(resolved.pageUid, params));
                      }
                      const url = new URL(resolved.href);
                      for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
                      url.searchParams.set('pageUid', resolved.pageUid);
                      await navigation.switchPage(resolved.pageUid, url.toString());
                  }
                : undefined,
            navigation?.parameterScope ? navigation.href : undefined
        );
        scope.events.configureSubroute(navigation && !session && navigation.locationMode !== 'isolated' ? (pageUid, params) => {
            if (!availableSubroutes(navigation.project.pages || [], navigation.pageUid).some(page => page.pageUid === pageUid)) {
                throw Error('目标子路由不在当前页面组中');
            }
            return navigation.switchPage(pageUid, navigation.href(pageUid, params));
        } : undefined);
    }, [scope, navigation, session]);
    useEffect(() => {
        scope.events.activate(eventsEnabled);
        const synchronize = () => {
            const changed = scope.actor !== null && scope.actor !== readToken();
            scope.runtime.setVisible(!document.hidden && !changed);
            if (changed) scope.runtime.cancelPending(dataIdentityChanged);
            setObservedIdentity(current => current.scope === scope && current.changed === changed ? current : { scope, changed });
        };
        synchronize();
        document.addEventListener('visibilitychange', synchronize);
        window.addEventListener('storage', synchronize);
        window.addEventListener('focus', synchronize);
        return () => {
            document.removeEventListener('visibilitychange', synchronize);
            window.removeEventListener('storage', synchronize);
            window.removeEventListener('focus', synchronize);
            scope.dispose();
        };
    }, [scope]);
    // 静态组件只订阅运行时变化，移动其他组件不应使整页控件重新渲染。
    const runtime = useMemo<ComponentRuntime>(() => ({
        scope,
        projectRequests: navigation?.requests,
        identity,
        owner,
        session,
        location,
        eventsEnabled,
        savedDataMode,
        context: {
            runtime: scope.variables.runtime,
            pageParams,
            getPageParamValue: readPageParameter,
            defaultScope: 'page'
        },
        error: variableState.error,
        requestError: identityChanged ? dataIdentityChanged : ''
    }), [scope, navigation?.requests, identity, owner, session, location, eventsEnabled, savedDataMode,
        pageParams, variableState, eventState, overlayState, identityChanged]);
    const value = useMemo(() => ({ ...runtime, document: screen, originalDocument }), [runtime, screen, originalDocument]);
    return <DataContext value={value}><ComponentRuntimeContext value={runtime}>{children}</ComponentRuntimeContext></DataContext>;
}

export function usePageVariableContext() {
    const context = useContext(DataContext);
    return {
        runtime: context?.scope.variables.runtime,
        context: context?.context,
        error: context?.error || '',
        state: context?.scope.variables.getSnapshot()
    };
}
export const usePageControlContext = () => useContext(DataContext);
export function useRuntimeCanvas<T extends DataRecord>(canvas: T) {
    const context = useContext(DataContext);
    const variableVersion = context?.scope.variables.getSnapshot().version;
    const projected = useMemo(
        () => (context ? canvasVariableProjection(canvas, context.context) : canvas),
        [canvas, context?.scope, variableVersion, context?.context.pageParams]
    );
    const stable = useRef(projected);
    stable.current = shareRuntime(stable.current, projected);
    return stable.current;
}
export function useRuntimeDocument(document: ScreenDocument) {
    const context = useContext(DataContext);
    return context ? context.scope.events.project(document) : document;
}
export function useComponentEvent(component: ScreenComponent) {
    const context = useComponentRuntime();
    return {
        enabled: context?.eventsEnabled === true,
        error: context?.scope.events.getSnapshot().error || '',
        emit: (trigger: string, data: DataRecord, options?: ComponentEventOptions) =>
            context?.eventsEnabled ? context.scope.events.emit(component.id, trigger, data, undefined, options) : undefined
    };
}
export function useRequestDependencies(leaf: DataRecord, scope: DataContextValue['scope'] | undefined) {
    const dependencies = [
        ...new Set(
            [
                ...(Array.isArray(record(leaf.dataAccessConfig).inputParams)
                    ? (record(leaf.dataAccessConfig).inputParams as unknown[])
                    : []
                )
                    .map(record)
                    .filter((item) => item.valueSource === 'component')
                    .map((item) => String(item.sourceComponentId || item.sourceKey || '')),
                ...(Array.isArray(record(record(leaf.dataModelConfig).parameterBindings).sharedDependencies)
                    ? (record(record(leaf.dataModelConfig).parameterBindings).sharedDependencies as unknown[])
                    : []
                ).map((item) => String(record(item).componentId || ''))
            ].filter(Boolean)
        )
    ].sort();
    const idsKey = JSON.stringify(dependencies);
    const subscribeDependencies = useMemo(
        () => (listener: () => void) => scope?.subscribe(dependencies, listener) || (() => {}),
        [scope, idsKey]
    );
    return useSyncExternalStore(
        subscribeDependencies,
        () => JSON.stringify(dependencies.map((id) => scope?.outputs[id])),
        () => '[]'
    );
}

function ownsAnalysisQuery(component: ScreenComponent) {
    const key = component.key || component.chartConfig?.key || '';
    return record(component.option.biQuery).enabled === true &&
        ((key === 'TablesBasic' && component.option.analysisMode === 'records') || Boolean(analysisQueryComponentKind(key, component.option)));
}

export function useComponentData(input: ScreenComponent) {
    const context = useComponentRuntime(),
        scope = context?.scope;
    const variableVersion = scope?.variables.getSnapshot().version;
    const eventVersion = scope?.events.getSnapshot().version;
    const bound = scope?.overlays.value(input.id, 'option', 'dataset');
    const projectedComponent = useMemo(
        () => withDataset(context ? componentVariableProjection(input, context.context) : input, bound),
        [input, scope, variableVersion, context?.context.pageParams, bound?.value, Boolean(bound)]
    );
    const stableComponent = useRef(projectedComponent);
    stableComponent.current = shareRuntime(stableComponent.current, projectedComponent);
    const component = stableComponent.current;
    const request = record(component.request);
    const ownsQuery = !context?.savedDataMode && ownsAnalysisQuery(component);
    const page = sourceMode(request) !== 0 ? use(DataContext) : null;
    const global = record(page?.document.requestGlobalConfig);
    const suspended = context?.savedDataMode || suspendsComponentRequest(component) || Boolean(bound);
    let leaf = request,
        leafError = '';
    try {
        leaf = resolvePondRequest(request, global);
    } catch (reason) {
        leafError = reason instanceof Error ? reason.message : '公共接口配置无效';
    }
    const dependencyValues = useRequestDependencies(leaf, scope);
    const planState = useMemo<{ plan: DataRequestPlan | null; error: string }>(() => {
        if (!page || sourceMode(request) === 0 || ownsQuery || suspended) return { plan: null, error: '' };
        try {
            if (page.requestError || page.error || leafError) throw Error(page.requestError || page.error || leafError);
            const plan = createDataRequestPlan(component, requestEnvironment(page));
            return { plan, error: '' };
        } catch (reason) {
            return { plan: null, error: reason instanceof Error ? reason.message : '数据源配置无效' };
        }
    }, [
        scope,
        request,
        global,
        ownsQuery,
        suspended,
        context?.context.runtime,
        context?.context.pageParams,
        context?.error,
        context?.requestError,
        context?.identity?.shareCode,
        context?.identity?.shareToken,
        leafError,
        dependencyValues,
        variableVersion,
        eventVersion,
        component.id,
        component.key,
        component.chartConfig?.key,
        component.option.analysisMode
    ]);
    const plan = planState.plan, remote = sourceMode(request) !== 0 && !ownsQuery && !suspended;
    const chartKey = component.key || component.chartConfig?.key || '';
    const nativeKind = ['Graph', 'Sankey', 'Heatmap'].includes(chartKey) && (!component.option.analysisMode || component.option.analysisMode === 'legacy') ? chartKey : '';
    const transformIdentity = nativeKind ? JSON.stringify([component.filter, request.dataTransformConfig, leaf.dataModelConfig, component.chartConfig?.chartFrame]) : '';
    const partial = useMemo(() => nativeKind && remote && plan && scope ? createHybridPartialProjection(nativeKind) : null,
        [scope, plan?.key, component.id, nativeKind, transformIdentity, remote]);
    const runtime = sourceMode(request) === 5 ? context?.projectRequests ?? scope?.runtime : scope?.runtime;
    const requestKey = plan?.key;
    const refresh = useCallback(() => {
        if (requestKey !== undefined) runtime?.refresh(requestKey);
    }, [runtime, requestKey]);
    const partialContext = useRef({ component, leaf, partial });
    const subscribe = useMemo(
        () => (listener: () => void) => {
            if (!plan || !runtime) return () => {};
            const observe = () => {
                const current = runtime.snapshot(plan.key), state = partialContext.current;
                if (current.result && state.partial) state.partial.observe(current.result, () => responseDataset(state.component, state.leaf, current.result));
            };
            const release = runtime.subscribe(plan, () => { observe(); listener(); });
            observe();
            return release;
        },
        [runtime, plan?.key, plan?.interval]
    );
    const snapshot = useSyncExternalStore(
        subscribe,
        () => runtime?.snapshot(plan?.key || ''),
        () => undefined
    );
    useLayoutEffect(() => {
        partialContext.current = { component, leaf, partial };
        if (snapshot?.result && partial) partial.observe(snapshot.result, () => responseDataset(component, leaf, snapshot.result));
    }, [component, leaf, partial, snapshot?.result]);
    const result = useMemo(() => {
        try {
            if (!remote || !context) {
                const transformStatic = sourceMode(request) === 0 && !bound && record(request.dataTransformConfig).applyToStatic === true;
                const data = component.option.dataset;
                const projected = transformStatic ? { ...component, option: {
                    ...component.option, dataset: applyComponentDataTransform(structuredClone(data), structuredClone(data), component),
                } } : component;
                return { component: withControlDataset(projected), error: '' };
            }
            const dataset = snapshot?.result && partial
                ? partial.read(snapshot.result, () => responseDataset(component, leaf, snapshot.result))
                : responseDataset(component, leaf, snapshot?.result);
            const modelRequest = sourceMode(leaf) === 3;
            const projected = {
                ...component,
                ...(modelRequest
                    ? { request: { ...request, requestDataType: 3, dataModelConfig: leaf.dataModelConfig } }
                    : sourceMode(request) === 5 ? { request: { ...request, requestDataType: 1 } } : {}),
                option: {
                    ...component.option,
                    dataset,
                    ...datasetModePatch(component)
                }
            };
            return { component: withControlDataset(componentVariableProjection(projected, context.context)), error: '' };
        } catch (reason) {
            return { component, error: reason instanceof Error ? reason.message : '数据整理失败' };
        }
    }, [component, snapshot?.result, snapshot?.updatedAt, remote, scope, leaf.requestDataType, leaf.dataModelConfig, partial, Boolean(bound)]);
    const error = planState.error || snapshot?.error || result.error;
    const controlValue = inputValueKey(result.component)
        ? JSON.stringify([
              readInputValue(result.component),
              result.component.option.selectedLabel,
              result.component.option.pageSize,
              ...((result.component.key || result.component.chartConfig?.key) === 'ProcessDiagram'
                  ? [result.component.option.currentEdge]
                  : []),
              ...((result.component.key || result.component.chartConfig?.key) === 'FloorPlanView'
                  ? [result.component.option.currentEntity]
                  : []),
              ...((result.component.key || result.component.chartConfig?.key) === 'GeofencePanel'
                  ? [result.component.option.currentEvent]
                  : [])
          ])
        : '';
    useEffect(() => {
        if (!scope) return;
        const controls = inputValueKey(result.component)
            ? { ...result.component.option, value: readInputValue(result.component) }
            : {};
        scope.publish(
            component.id,
            ownsQuery && component.option.dataMode !== 'sample' && !bound ? undefined : remote
                ? snapshot?.result && !error
                    ? {
                          ...controls,
                          dataset: result.component.option.dataset,
                          data: snapshot.result.data,
                          response: snapshot.result.response,
                          request: component.request
                      }
                    : undefined
                : { ...controls, dataset: result.component.option.dataset },
            remote && snapshot?.result && !error ? plan?.key : undefined
        );
    }, [
        scope,
        component.id,
        ownsQuery,
        component.option.dataMode,
        Boolean(bound),
        remote,
        error,
        result.component.option.dataset,
        snapshot?.result?.response,
        component.request,
        plan?.key,
        controlValue
    ]);
    useEffect(() => () => scope?.publish(component.id, undefined), [scope, component.id]);
    return {
        component: result.component,
        remote,
        loading: remote && !error && (snapshot?.status === 'loading' || (!snapshot && Boolean(plan))),
        error,
        requestIdentity: plan?.key || '',
        updatedAt: snapshot?.updatedAt || '',
        response: snapshot?.result?.response,
        canRefresh: Boolean(plan),
        refresh
    };
}

export function useComponentSource(component: ScreenComponent) {
    const context = useContext(DataContext),
        scope = context?.scope;
    const subscribe = useMemo(
        () => (listener: () => void) => scope?.subscribe([component.id], listener) || (() => {}),
        [scope, component.id]
    );
    const output = useSyncExternalStore(
        subscribe,
        () => scope?.outputs[component.id],
        () => undefined
    );
    return readComponentSource(component, output, context?.scope.overlays.value(component.id, 'option', 'dataset'), context?.savedDataMode);
}
function useCurrentSource(input: ScreenComponent, modelOnly: boolean) {
    const context = useContext(DataContext), scope = context?.scope, variableVersion = scope?.variables.getSnapshot().version,
        eventVersion = scope?.events.getSnapshot().version, bound = scope?.overlays.value(input.id, 'option', 'dataset');
    const component = useMemo(
        () => withDataset(context ? componentVariableProjection(input, context.context) : input, bound),
        [input, scope, variableVersion, context?.context.pageParams, bound?.value, Boolean(bound)]
    );
    const request = record(component.request), global = record(context?.document.requestGlobalConfig);
    let leaf = request, leafError = '';
    try { leaf = resolvePondRequest(request, global); }
    catch (reason) { leafError = reason instanceof Error ? reason.message : '公共接口配置无效'; }
    const dependencyValues = useRequestDependencies(leaf, scope), source = useComponentSource(component);
    const plan = useMemo(() => {
        if (!context || context.savedDataMode || (modelOnly ? sourceMode(leaf) !== 3 : sourceMode(leaf) === 0) || bound || suspendsComponentRequest(component) || context.requestError || context.error || leafError) return null;
        try { return createDataRequestPlan(component, requestEnvironment(context)); }
        catch { return null; }
    }, [scope, component, request, global, bound, modelOnly, context?.context.runtime, context?.context.pageParams, context?.error, context?.requestError,
        context?.identity?.shareCode, context?.identity?.shareToken, context?.savedDataMode, leafError, dependencyValues, variableVersion, eventVersion]);
    return scope && plan && source.available && scope.isCurrentRequest(input.id, plan.key) ? source : undefined;
}
export function useCurrentComponentSource(input: ScreenComponent) {
    return useCurrentSource(input, false);
}
export function useCurrentModelResponse(input: ScreenComponent) {
    return useCurrentSource(input, true)?.response;
}
export function useComponentPreview(input: ScreenComponent) {
    const context = useContext(DataContext),
        scope = context?.scope;
    const subscribe = useMemo(
        () => (listener: () => void) => scope?.subscribe([input.id], listener) || (() => {}),
        [scope, input.id]
    );
    const output = useSyncExternalStore(
        subscribe,
        () => scope?.outputs[input.id],
        () => undefined
    );
    return componentPreview(input, output, context);
}
function withDataset(input: ScreenComponent, override?: { value: unknown }): ScreenComponent {
    return override ? { ...input, option: { ...input.option, dataset: override.value } } : input;
}
function withControlDataset(input: ScreenComponent): ScreenComponent {
    const kind = input.key || input.chartConfig?.key;
    if (kind === 'InputsTimeline') return projectTimelineDataset(input);
    const dataset = kind === 'InputsRadioGroup' ? radioDataset(input.option.dataset, false) : kind === 'InputsTreeSelect' ? treeDataset(input.option.dataset) : kind === 'InputsSelect' ? selectSourceDataset(input, false) : input.option.dataset;
    return dataset === input.option.dataset ? input : { ...input, option: { ...input.option, dataset } };
}
function componentPreview(input: ScreenComponent, output: unknown, context: DataContextValue | null) {
    const bound = context?.scope.overlays.value(input.id, 'option', 'dataset'),
        source = readComponentSource(input, output, bound, context?.savedDataMode),
        ownsQuery = ownsAnalysisQuery(input),
        remote = !context?.savedDataMode && !bound && ((ownsQuery && input.option.dataMode !== 'sample') || (sourceMode(input.request) !== 0 && !suspendsComponentRequest(input) && !ownsQuery));
    const projected = {
        ...input,
        option: {
            ...input.option,
            ...(remote ? { dataset: source.available ? record(output).dataset : undefined, ...((input.key || input.chartConfig?.key) === 'InputsTimeline' ? datasetModePatch(input) : {}) } : {})
        }
    };
    return {
        component: withControlDataset(withDataset(context ? componentVariableProjection(projected, context.context) : projected, bound)),
        available: !remote || source.available,
        remote
    };
}
export function useComponentPreviewReader() {
    const context = useContext(DataContext);
    return (input: ScreenComponent) => componentPreview(input, context?.scope.outputs[input.id], context);
}
export function useCurrentComponentPreviewReader() {
    const context = useContext(DataContext);
    return (input: ScreenComponent) => {
        const preview = componentPreview(input, context?.scope.outputs[input.id], context);
        if (!preview.remote) return preview;
        let current = false;
        if (context && preview.available && !context.error && !context.requestError) {
            try {
                const component = componentVariableProjection(input, context.context), plan = createDataRequestPlan(component, requestEnvironment(context));
                current = Boolean(plan && context.scope.isCurrentRequest(input.id, plan.key));
            } catch { /* 未能确认请求身份时不使用旧数据。 */ }
        }
        return current ? preview : { ...preview, available: false, component: { ...preview.component, option: { ...preview.component.option, dataset: undefined } } };
    };
}
function readComponentSource(component: ScreenComponent, output: unknown, bound?: { value: unknown }, savedDataMode = false) {
    if (bound) return { data: bound.value, response: bound.value, available: true };
    if (savedDataMode) return { data: component.option.dataset, response: component.option.dataset, available: component.option.dataset !== undefined };
    if (ownsAnalysisQuery(component)) return component.option.dataMode === 'sample'
        ? { data: component.option.dataset, response: component.option.dataset, available: component.option.dataset !== undefined }
        : { data: undefined, response: undefined, available: false };
    if (sourceMode(component.request) === 0 || suspendsComponentRequest(component))
        return {
            data: component.option.dataset,
            response: component.option.dataset,
            available: component.option.dataset !== undefined
        };
    const current = record(output),
        available = Boolean(output) && JSON.stringify(current.request) === JSON.stringify(component.request);
    return {
        data: available ? current.data : undefined,
        response: available ? current.response : undefined,
        available
    };
}
export function useDataSourceReader() {
    const context = useContext(DataContext);
    return (component: ScreenComponent) =>
        readComponentSource(
            component,
            context?.scope.outputs[component.id],
            context?.scope.overlays.value(component.id, 'option', 'dataset'),
            context?.savedDataMode
        );
}
