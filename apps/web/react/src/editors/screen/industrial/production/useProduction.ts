import { useEffect, useMemo, useRef, useState } from 'react';
import { findComponentById, record, type ScreenDocument } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { useControlClock, usePageVisibility } from '../../controls/clock';
import { useVideoScene, useVideoSceneReadiness } from '../../monitor/video/scene';
import { useEmbeddedScenes } from '../../w3d/scope';
import type { ScreenRendererProps } from '../../types';
import { bindProductionRuntime, productionControlOwner, type ProductionAction, type ProductionTarget } from './runtime';
import type { ProductionOption } from './model';

interface ProductionClient {
    refresh(): Promise<boolean>;
    flush(): void;
    run(command: ProductionAction): Promise<boolean>;
    openProcessDetail(): Promise<boolean>;
    status(): ProductionTarget['status'] | null;
}

function sourceIdentity(document: ScreenDocument | undefined, id: string) {
    const source = document && findComponentById(document, id);
    return source ? JSON.stringify([source.key || source.chartConfig?.key, source.option.sceneRef, source.option.featureRef, source.option.dataMode]) : '';
}

export function useProduction({ component, editing, interacting }: ScreenRendererProps) {
    const context = usePageControlContext(), events = useComponentEvent(component), visible = usePageVisibility();
    const option = component.option as unknown as ProductionOption, scene = useVideoScene(option.sceneRef || ''), embedded = useEmbeddedScenes(), actor = readToken();
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene);
    const enabled = Boolean(context && events.enabled && option.dataMode === 'bound'), canInteract = Boolean(enabled && visible && (!editing || interacting));
    const key = JSON.stringify([scene.target?.id, option.sceneRef, option.featureRef, enabled]);
    const authored = sourceIdentity(context?.document, component.id);
    const binding = useMemo(() => ({}), [context?.scope, context?.session, embedded, scene.runtime, scene.target?.id, fingerprint, readiness, component.id, key, actor, authored]);
    const liveBinding = useRef(binding); liveBinding.current = binding;
    const visibilityEpoch = useRef(0), renderEpoch = visibilityEpoch.current;
    const interaction = useRef({ canInteract, revision: 0 });
    if (interaction.current.canInteract !== canInteract) interaction.current = { canInteract, revision: interaction.current.revision + 1 };
    const renderRevision = interaction.current.revision;
    const permissionAllowed = events.enabled && (!editing || interacting === true), permission = useRef({ allowed: permissionAllowed, revision: 0 });
    if (permission.current.allowed !== permissionAllowed) permission.current = { allowed: permissionAllowed, revision: permission.current.revision + 1 };
    const documentCurrent = () => {
        if (!context?.session || !scene.target) return true;
        const document = context.session.getSnapshot().document, target = findComponentById(context.scope.events.project(document), scene.target.id);
        return Boolean(target && (target.key || target.chartConfig?.key) === 'W3DEditor' && JSON.stringify([target.option.projectData, target.option.projectSource]) === fingerprint && sourceIdentity(document, component.id) === authored);
    };
    const latest = useRef({ context, events, option, scene, canInteract, fingerprint, readiness, binding, editing, interacting }); latest.current = { context, events, option, scene, canInteract, fingerprint, readiness, binding, editing, interacting };
    const owner = useMemo(() => context ? productionControlOwner(context.scope, component.id) : '', [context?.scope, component.id]);
    const client = useRef<ProductionClient | null>(null), invalidateRef = useRef<() => void>(() => {}), cancelNavigationRef = useRef<() => void>(() => {}), [busy, setBusy] = useState(false);
    useEffect(() => { if (!permissionAllowed) cancelNavigationRef.current(); }, [permissionAllowed]);
    const [view, setView] = useState<{ binding: typeof binding; epoch: number; instance: unknown; sources: ProductionTarget[]; error: string } | null>(null);
    const current = visible && !document.hidden && view?.binding === binding && view.epoch === renderEpoch && view.instance === scene.runtime?.getScene() && readiness?.ready() && documentCurrent() ? view : null, sources = current?.sources || [];
    const matches = option.featureRef ? sources.filter(source => source.featureRef === option.featureRef) : sources;
    const selected = matches.length === 1 ? matches[0] : null, status = selected?.status || null, catalog = selected?.catalog || null;
    useEffect(() => {
        if (!enabled || !context || !scene.runtime || !scene.target) { client.current = null; setBusy(false); return; }
        const runtime = scene.runtime, sceneId = scene.target.id, scope = context.scope, outputs = scope.overlays.createOwner(), abort = new AbortController();
        const authoredSource = () => sourceIdentity(latest.current.context?.session?.getSnapshot().document || latest.current.context?.document, component.id);
        let disposed = false, pending = false, generation = 0, sceneGeneration = 0, lastRead = 0, navigationRun: string | null = null;
        let reading: { epoch: number; cancel: AbortController; promise: Promise<boolean> } | null = null;
        let acting: { epoch: number; cancel: AbortController } | null = null;
        let sdk: any = null, adapter: ReturnType<typeof bindProductionRuntime> | null = null, entries: ProductionTarget[] = [], error = '';
        let confirmed: unknown = null;
        const selectedSource = () => { const entriesForRef = option.featureRef ? entries.filter(source => source.featureRef === option.featureRef) : entries; return entriesForRef.length === 1 ? entriesForRef[0] : null; };
        const alive = (run: number) => !disposed && !abort.signal.aborted && run === generation && !document.hidden && latest.current.binding === binding && readToken() === actor && documentCurrent();
        const ready = (run: number) => alive(run) && embedded?.readiness(sceneId) === readiness && readiness?.ready() === true;
        const assertCurrent = (run: number) => {
            abort.signal.throwIfAborted();
            if (!ready(run))
                throw Error('生产控制来源、页面或身份已变化，请重新操作');
        };
        const clearSnapshot = () => {
            confirmed = null; entries = []; pending = false; lastRead = 0; setView(null);
            outputs.batch(() => { outputs.release(component.id, 'option', 'currentTime'); outputs.release(component.id, 'option', 'currentStage'); outputs.release(component.id, 'option', 'isPlaying'); });
        };
        const invalidate = () => {
            generation++; reading?.cancel.abort(); reading = null; acting?.cancel.abort();
            if (navigationRun) scope.industrialAgent.runs.stopIndustrialAgentRun(navigationRun, '生产场景或页面可见性已变化');
            clearSnapshot();
        };
        invalidateRef.current = invalidate;
        const publish = (run = generation) => {
            if (!ready(run) || !confirmed || runtime.getScene() !== confirmed) return;
            const source = selectedSource(), state = source?.status;
            outputs.batch(() => { outputs.set(component.id, 'option', 'currentTime', state?.time ?? null); outputs.set(component.id, 'option', 'currentStage', state && source?.catalog?.stages[state.index]?.id || null); outputs.set(component.id, 'option', 'isPlaying', state?.playing || false); });
            setView({ binding, epoch: visibilityEpoch.current, instance: confirmed, sources: [...entries], error }); pending = false;
        };
        const receive = (event: { componentId: string; featureRef: string; status: ProductionTarget['status'] }) => {
            if (!ready(generation) || !confirmed || runtime.getScene() !== confirmed || sdk !== confirmed || acting && acting.epoch !== generation) return;
            const matched = entries.filter(source => source.featureRef === event.featureRef);
            if (matched.length !== 1) return;
            const source = matched[0], selected = selectedSource(), previousIndex = source.status.index;
            entries = entries.map(item => item === source ? { ...source, status: event.status } : item); pending = true;
            if (selected === source && previousIndex !== event.status.index) void latest.current.events.emit('stageChange', { value: source.catalog?.stages[event.status.index]?.id || '', data: event.status, componentId: component.id });
        };
        const currentAdapter = () => {
            const current = runtime.getScene(); if (!current) throw Error('三维场景尚未就绪');
            if (current !== sdk) {
                if (adapter) { const previous = adapter; void previous.releaseOwner(owner).catch(reason => console.error('旧生产场景释放失败', reason)); previous.dispose(); }
                sdk = current; sceneGeneration++; entries = []; adapter = bindProductionRuntime(sceneId, () => runtime.getScene(), receive);
            }
            return adapter!;
        };
        const refresh = () => {
            if (disposed || document.hidden || !documentCurrent()) return Promise.resolve(false);
            if (reading?.epoch === generation) return reading.promise;
            if (acting?.epoch === generation) return Promise.resolve(false);
            const run = generation, cancel = new AbortController();
            let attempt!: Promise<boolean>;
            attempt = (async () => {
                try {
                    await wait(AbortSignal.any([abort.signal, cancel.signal])); assertCurrent(run);
                    const current = currentAdapter(), expected = sdk, version = sceneGeneration;
                    const result = await current.execute({ action: 'inspect' }, { owner }); assertCurrent(run);
                    if (expected !== runtime.getScene() || version !== sceneGeneration) throw Error('生产场景已被替换，请重新读取');
                    entries = result.sources; confirmed = expected; error = ''; lastRead = Date.now(); publish(run); return true;
                } catch (reason) {
                    if (alive(run) && !cancel.signal.aborted) {
                        clearSnapshot(); error = reason instanceof Error ? reason.message : '生产实例读取失败'; lastRead = Date.now();
                        setView({ binding, epoch: visibilityEpoch.current, instance: runtime.getScene(), sources: [], error });
                    } else if (!disposed && run === generation && !document.hidden && !documentCurrent()) invalidate();
                    return false;
                } finally { if (reading?.promise === attempt) reading = null; }
            })();
            reading = { epoch: run, cancel, promise: attempt }; return attempt;
        };
        const perform = async (work: (run: number, authorized: () => boolean) => Promise<void>) => {
            if (acting || !latest.current.canInteract || disposed || document.hidden) return false;
            if (!ready(generation) || confirmed && runtime.getScene() !== confirmed) { if (confirmed) invalidate(); return false; }
            if (!confirmed) return false;
            const run = generation, cancel = new AbortController(), revision = interaction.current.revision, ticket = { epoch: run, cancel };
            const authorized = () => latest.current.canInteract && interaction.current.revision === revision;
            acting = ticket; setBusy(true); error = '';
            try { await wait(AbortSignal.any([abort.signal, cancel.signal])); assertCurrent(run); if (!authorized()) throw Error('生产控制已暂停'); await work(run, authorized); assertCurrent(run); if (!authorized()) throw Error('生产控制已暂停'); publish(run); return true; }
            catch (reason) { if (alive(run) && authorized() && !cancel.signal.aborted) { error = reason instanceof Error ? reason.message : '生产控制失败'; publish(run); } else if (!disposed && run === generation && !document.hidden && !documentCurrent()) invalidate(); return false; }
            finally { if (acting === ticket) acting = null; if (!disposed) setBusy(false); }
        };
        const run = (command: ProductionAction) => perform(async (epoch, authorized) => {
            const current = currentAdapter(), source = selectedSource(), expected = sdk, version = sceneGeneration;
            if (!source?.status.ready) throw Error('请绑定唯一且已就绪的生产演示实例');
            const canvas = record(latest.current.context?.document.editCanvasConfig);
            if (command.action !== 'setDetailsExpanded') scope.industrialWorkbenches.takeOverIndustrialWorkbench({ businessProjectId: String(canvas.projectId || ''), pageUid: String(canvas.pageUid || ''), sceneRef: sceneId });
            const result = await current.execute({ ...command, featureRef: source.featureRef }, { owner }); assertCurrent(epoch);
            if (!authorized() || expected !== runtime.getScene() || version !== sceneGeneration) throw Error('生产场景已被替换，请重新操作');
            entries = result.sources;
            const currentSource = result.sources.filter(item => item.featureRef === source.featureRef);
            if (currentSource.length !== 1) throw Error('生产实例已被替换');
            await latest.current.events.emit('controlSuccess', { action: command.action, featureRef: source.featureRef, data: currentSource[0].status, componentId: component.id });
        });
        const openProcessDetail = async () => {
            if (acting || disposed || !latest.current.canInteract || document.hidden) return false;
            if (!ready(generation) || confirmed && runtime.getScene() !== confirmed) { if (confirmed) invalidate(); return false; }
            if (!confirmed) return false;
            const run = generation, cancel = new AbortController(), ticket = { epoch: run, cancel }, started = visibilityEpoch.current, permissionRevision = permission.current.revision;
            acting = ticket; setBusy(true); error = '';
            const runId = `ui-production-navigation:${component.id}:${crypto.randomUUID()}`, expected = runtime.getScene(); navigationRun = runId;
            const navigation = scope.industrialAgent.runs.industrialRunContext(runId, crypto.randomUUID(), '查看关联工序业务');
            const cancelNavigation = () => scope.industrialAgent.runs.stopIndustrialAgentRun(runId, '关联工序的交互权限已变化');
            cancelNavigationRef.current = cancelNavigation;
            const stopWhenInactive = scope.events.onActivationChange(active => { if (!active) cancelNavigation(); });
            navigation.onRelease(stopWhenInactive);
            const session = latest.current.context?.session;
            let selectionValid = true;
            if (latest.current.editing && latest.current.interacting && session) {
                const selectionCurrent = () => { const selection = session.getSnapshot().selection; return selection.length === 1 && selection[0] === component.id; };
                const stopOnSelection = session.subscribe(() => { if (!selectionCurrent()) cancelNavigation(); });
                navigation.onRelease(stopOnSelection); selectionValid = selectionCurrent();
            }
            const stopWhenHidden = () => { if (document.hidden) scope.industrialAgent.runs.stopIndustrialAgentRun(runId, '页面已隐藏'); };
            document.addEventListener('visibilitychange', stopWhenHidden);
            navigation.onRelease(() => document.removeEventListener('visibilitychange', stopWhenHidden));
            if (!scope.events.isActive() || !selectionValid) cancelNavigation();
            const check = () => { navigation.signal.throwIfAborted(); if (document.hidden || visibilityEpoch.current !== started || !scope.events.isActive() || !permission.current.allowed || permission.current.revision !== permissionRevision || runtime.getScene() !== expected || readToken() !== actor || !documentCurrent()) throw Error('关联工序的场景、交互权限或身份已变化'); };
            try {
                await wait(AbortSignal.any([abort.signal, cancel.signal, navigation.signal])); assertCurrent(run); navigation.signal.throwIfAborted(); if (!latest.current.canInteract) throw Error('生产控制已暂停'); const source = selectedSource(); if (!source?.status.ready) throw Error('生产实例尚未就绪');
                const canvas = record(latest.current.context?.document.editCanvasConfig), identity = { businessProjectId: String(canvas.projectId || ''), pageUid: String(canvas.pageUid || ''), sceneRef: sceneId };
                const workbench = scope.industrialWorkbenches.getIndustrialWorkbench(identity, 'production');
                if (!workbench || !workbench.ready() || workbench.getState().productionRef !== source.featureRef) throw Error('关联工序工作台未就绪或未绑定当前生产实例');
                navigation.onRelease(() => scope.industrialWorkbenches.releaseIndustrialWorkbenchOwner(identity, navigation.owner));
                scope.industrialWorkbenches.takeOverIndustrialWorkbench(identity);
                const target = await scope.industrialWorkbenches.activateIndustrialWorkbench(identity, 'production', undefined, navigation); check();
                if (target.getState().productionRef !== source.featureRef) throw Error('关联生产实例已变化');
                const data = await target.execute('open_process_detail', { featureRef: source.featureRef }, navigation); check();
                if (!disposed) await latest.current.events.emit('controlSuccess', { action: 'openProcessDetail', featureRef: source.featureRef, data, componentId: component.id });
                return true;
            } catch (reason) { if (alive(run) && !cancel.signal.aborted) { error = reason instanceof Error ? reason.message : '关联工序跳转失败'; publish(run); } return false; }
            finally { document.removeEventListener('visibilitychange', stopWhenHidden); scope.industrialAgent.runs.finishIndustrialAgentRun(runId); if (cancelNavigationRef.current === cancelNavigation) cancelNavigationRef.current = () => {}; if (navigationRun === runId) navigationRun = null; if (acting === ticket) acting = null; if (!disposed) setBusy(false); }
        };
        const owned: ProductionClient = { refresh, run, openProcessDetail, status: () => ready(generation) && confirmed === runtime.getScene() ? selectedSource()?.status || null : null, flush: () => {
            if (disposed || document.hidden) return;
            if (latest.current.binding !== binding || readToken() !== actor) { if (confirmed || entries.length || reading) invalidate(); return; }
            if (!documentCurrent()) { if (confirmed || entries.length || reading) invalidate(); return; }
            if (embedded?.readiness(sceneId) !== readiness || !readiness?.ready() || confirmed && runtime.getScene() !== confirmed) {
                if (confirmed || entries.length) invalidate();
                if (!reading && Date.now() - lastRead >= 1000) void refresh();
                return;
            }
            if (!confirmed) { if (!reading && Date.now() - lastRead >= 1000) void refresh(); return; }
            if (pending) publish();
            if (Date.now() - lastRead >= 1000) void refresh();
        } }; client.current = owned;
        const onVisibility = () => { visibilityEpoch.current++; invalidate(); if (!document.hidden) void refresh(); };
        document.addEventListener('visibilitychange', onVisibility);
        setBusy(false); if (!document.hidden) void refresh();
        return () => {
            const sourceChanged = latest.current.context?.scope !== scope || latest.current.scene.runtime !== runtime || latest.current.scene.target?.id !== sceneId || latest.current.fingerprint !== fingerprint || latest.current.readiness !== readiness || latest.current.option.featureRef !== option.featureRef || latest.current.option.sceneRef !== option.sceneRef || authoredSource() !== authored || !latest.current.events.enabled || readToken() !== actor || sdk && runtime.getScene() !== sdk;
            disposed = true; generation++; abort.abort(); reading?.cancel.abort(); document.removeEventListener('visibilitychange', onVisibility);
            if (sourceChanged && adapter) { const previous = adapter; void previous.releaseOwner(owner).catch(reason => console.error('旧生产场景释放失败', reason)); }
            adapter?.dispose(); outputs.dispose(); if (client.current === owned) client.current = null; if (invalidateRef.current === invalidate) invalidateRef.current = () => {};
            // 工作台刷新会临时覆盖 dataMode 并隐藏控件；作者绑定变化和页面只读仍须取消。
            if (navigationRun && sourceChanged) scope.industrialAgent.runs.stopIndustrialAgentRun(navigationRun, '生产导航来源已变化');
        };
    }, [binding]);
    // 画面由 SDK 逐帧驱动；控件只合并读取状态，避免每帧重绘整张二维画布。
    useControlClock(enabled && visible, 250, () => client.current?.flush());
    const detailsBinding = useRef('');
    useEffect(() => { detailsBinding.current = ''; }, [current?.instance]);
    useEffect(() => {
        const binding = JSON.stringify([scene.target?.id, selected?.featureRef, option.showDetails]);
        if (!canInteract || !status?.ready || busy || detailsBinding.current === binding) return;
        detailsBinding.current = binding;
        void client.current?.run({ action: 'setDetailsExpanded', expanded: Boolean(option.showDetails && window.matchMedia('(min-width: 1000px)').matches) });
    }, [canInteract, status?.ready, busy, scene.target?.id, selected?.featureRef, option.showDetails, current?.instance]);
    // 只在物料选择变化时自动展开，保留用户随后手动收起的状态。
    useEffect(() => { if (status?.selection?.id && option.showDetails && !status.detailsExpanded && canInteract) void client.current?.run({ action: 'setDetailsExpanded', expanded: true }); }, [status?.selection?.id]);
    const callbackCurrent = () => {
        const validSource = documentCurrent() && readToken() === actor;
        if (!validSource && liveBinding.current === binding && renderEpoch === visibilityEpoch.current) invalidateRef.current();
        return validSource && visible && !document.hidden && renderEpoch === visibilityEpoch.current && renderRevision === interaction.current.revision && liveBinding.current === binding;
    };
    const message = option.dataMode === 'pending' ? '请绑定三维场景中的 ProductionFlow 组件' : option.dataMode === 'sample' ? '示例控制界面，不驱动场景' : !enabled ? '当前审核为只读，生产控制已暂停' : !visible ? '页面已隐藏，生产控制已暂停' : scene.message || (!current ? '正在确认当前生产场景' : !selected ? !sources.length ? '场景尚未注册 ProductionFlow 实例' : option.featureRef && !matches.length ? `未找到稳定引用 ${option.featureRef}` : '生产实例引用不唯一，请明确选择' : status?.error || status?.waitingReason || '');
    const viewError = visible && view?.binding === binding && view.epoch === renderEpoch ? view.error : '';
    return { option, scene, sceneFingerprint: fingerprint, sceneInstance: current?.instance || null, sources, selected, status, catalog, message, busy, error: viewError, canInteract, interactive: Boolean(canInteract && status?.ready && !busy), getStatus: () => callbackCurrent() && current ? client.current?.status() || null : null, refresh: () => callbackCurrent() ? client.current?.refresh() || Promise.resolve(false) : Promise.resolve(false), run: (command: ProductionAction) => callbackCurrent() && canInteract ? client.current?.run(command) || Promise.resolve(false) : Promise.resolve(false), openProcessDetail: () => callbackCurrent() && canInteract ? client.current?.openProcessDetail() || Promise.resolve(false) : Promise.resolve(false), selectSource: (featureRef: string) => { if (callbackCurrent() && canInteract && !busy && sources.some(source => source.featureRef === featureRef)) context?.scope.events.updateOption(component.id, { featureRef }); } };
}
