import { useEffect, useMemo, useRef, useState } from 'react';
import { findComponentById, type ScreenDocument } from '@w3d/screen-core';
import type { IndustrialSessionCommand } from '@w3d/contracts/schemas';
import { readToken } from '../../../../../../../api/client';
import { useComponentEvent, usePageControlContext } from '../../../../../data/provider';
import { useControlClock, usePageVisibility } from '../../../../../controls/clock';
import { useVideoScene, useVideoSceneReadiness } from '../../../../../monitor/video/scene';
import { useEmbeddedScenes } from '../../../../../w3d/scope';
import { useRuntimeOutputs } from '../../../../../runtime/useOutputs';
import { bindProductionRuntime, productionControlOwner, type ProductionAction, type ProductionTarget } from '../../../../../industrial/production/runtime';
import type { IndustrialControls } from '../../../../../industrial/controls/model';
import type { ScreenRendererProps } from '../../../../../types';
import { option as defaults } from '../defaults';
import type { SceneTimeOption } from '../model';

type Controls = Pick<IndustrialControls, 'mode' | 'sessionId' | 'version' | 'operations' | 'production' | 'operationsScenario' | 'actions' | 'rates' | 'scenarios'>;
type Source = Pick<ProductionTarget, 'featureRef' | 'name'> & { status: Pick<ProductionTarget['status'], 'active' | 'ready' | 'error' | 'waitingReason'> };
interface View { key: object; epoch: number; instance: unknown; controls: Controls | null; sources: Source[]; phase: string; hostMode: string; message: string; error: string }
interface Client { refresh(): Promise<boolean>; flush(): void; operation(command: IndustrialSessionCommand): Promise<boolean>; production(command: ProductionAction): Promise<boolean> }
const shortSource = (source: ProductionTarget): Source => ({ featureRef: source.featureRef, name: source.name, status: { active: source.status.active, ready: source.status.ready, error: source.status.error, waitingReason: source.status.waitingReason } });
function sourceIdentity(document: ScreenDocument | undefined, id: string) {
    const source = document && findComponentById(document, id);
    return source ? JSON.stringify([source.key || source.chartConfig?.key, source.option.sceneRef, source.option.productionRef, source.option.dataMode]) : '';
}

export function useIndustrialTime(props: ScreenRendererProps) {
    const { component, editing, interacting } = props, option = { ...defaults, ...component.option } as SceneTimeOption, context = usePageControlContext(), events = useComponentEvent(component), embedded = useEmbeddedScenes();
    const scene = useVideoScene(option.sceneRef), actor = readToken(), visible = usePageVisibility(), enabled = Boolean(context && events.enabled && option.dataMode === 'bound'), active = Boolean(enabled && visible && !document.hidden && (!editing || interacting === true));
    const { fingerprint, readiness, wait } = useVideoSceneReadiness(scene), authored = sourceIdentity(context?.document, component.id);
    const key = useMemo(() => ({}), [context?.scope, context?.session, embedded, component.id, scene.runtime, scene.target?.id, fingerprint, readiness, scene.businessKey, option.sceneRef, option.productionRef, actor, enabled, authored]);
    const liveKey = useRef(key); liveKey.current = key;
    const visibilityEpoch = useRef(0), renderEpoch = visibilityEpoch.current;
    const [view, setView] = useState<View | null>(null), [busy, setBusy] = useState(false), client = useRef<Client | null>(null), invalidateRef = useRef<() => void>(() => {});
    const owner = useMemo(() => context ? productionControlOwner(context.scope, component.id) : '', [context?.scope, component.id]);
    const documentCurrent = () => {
        if (!context?.session || !scene.target) return true;
        const document = context.session.getSnapshot().document, target = findComponentById(context.scope.events.project(document), scene.target.id);
        return Boolean(target && (target.key || target.chartConfig?.key) === 'W3DEditor' && JSON.stringify([target.option.projectData, target.option.projectSource]) === fingerprint && sourceIdentity(document, component.id) === authored);
    };
    const current = visible && !document.hidden && view?.key === key && view.epoch === renderEpoch && view.instance === scene.runtime?.getScene() && readiness?.ready() && documentCurrent() ? view : null, controls = current?.controls || null, domain = controls?.mode || null, clock = controls && domain ? controls[domain] : null;
    const matches = (current?.sources || []).filter(source => !option.productionRef || source.featureRef === option.productionRef), production = matches.length === 1 ? matches[0] : null;
    const outputs = useRuntimeOutputs(component.id, { currentValue: null, currentSeconds: clock?.seconds ?? null, currentDomain: domain, isPlaying: clock?.playing ?? false }, Boolean(current && enabled && visible));
    const interaction = useRef({ active, revision: 0 });
    if (interaction.current.active !== active) interaction.current = { active, revision: interaction.current.revision + 1 };
    const renderRevision = interaction.current.revision;
    const latest = useRef({ key, context, events, option, active, editing, outputs, scene, fingerprint, readiness }); latest.current = { key, context, events, option, active, editing, outputs, scene, fingerprint, readiness };
    useEffect(() => {
        if (!enabled || !scene.runtime || !scene.target || !context) { client.current = null; setBusy(false); return; }
        const runtime = scene.runtime, sceneId = scene.target.id, scope = context.scope, abort = new AbortController();
        const authoredSource = () => sourceIdentity(latest.current.context?.session?.getSnapshot().document || latest.current.context?.document, component.id);
        let disposed = false, generation = 0, instance: any = null, confirmed: unknown = null, adapter: ReturnType<typeof bindProductionRuntime> | null = null, sources: Source[] = [], error = '', lastRead = 0, signature = '', eventSignature = '';
        let pending: { epoch: number; cancel: AbortController; promise: Promise<boolean> } | null = null, acting: { epoch: number } | null = null;
        const alive = (run: number) => !disposed && !abort.signal.aborted && run === generation && !document.hidden && latest.current.key === key && latest.current.context?.scope === scope && readToken() === actor && documentCurrent();
        const ready = (run: number) => alive(run) && embedded?.readiness(sceneId) === readiness && readiness?.ready() === true;
        const assertCurrent = (run: number) => { abort.signal.throwIfAborted(); if (!ready(run)) throw Error('场景、页面或身份已变化，请重新操作'); };
        const invalidate = () => {
            generation++; pending?.cancel.abort(); pending = null; confirmed = null; sources = []; lastRead = 0; signature = ''; eventSignature = ''; setView(null);
            latest.current.outputs({ currentValue: null, currentSeconds: null, currentDomain: null, isPlaying: false });
        };
        invalidateRef.current = invalidate;
        const ensure = () => {
            const next = runtime.getScene(); if (!next) throw Error('三维场景尚未就绪');
            if (next !== instance) {
                if (adapter) { const previous = adapter; void previous.releaseOwner(owner).catch(reason => console.error('旧生产场景释放失败', reason)); previous.dispose(); }
                instance = next; sources = []; lastRead = 0; eventSignature = ''; signature = '';
                const expected = next;
                adapter = bindProductionRuntime(component.id, () => expected, event => { if (ready(generation) && confirmed === expected && runtime.getScene() === expected && (!acting || acting.epoch === generation)) { const found = sources.find(item => item.featureRef === event.featureRef); if (found) Object.assign(found, shortSource({ ...found, status: event.status, catalog: null })); } });
            }
            return next;
        };
        const host = () => embedded?.industrial(sceneId), readControls = (): Controls | null => {
            const value = ensure().getRuntimeService('industrial')?.getControlState() as IndustrialControls | null | undefined;
            return value ? { mode: value.mode, sessionId: value.sessionId, version: value.version, operations: value.operations, production: value.production, operationsScenario: value.operationsScenario, actions: value.actions, rates: value.rates, scenarios: value.scenarios } : null;
        };
        const publish = (run = generation) => {
            assertCurrent(run); if (!confirmed || runtime.getScene() !== confirmed) throw Error('工业场景已替换，请重新读取');
            const status = host()?.getStatus(), values = readControls(), domain = values?.mode, clock = domain ? values?.[domain] : null;
            const next: View = { key, epoch: visibilityEpoch.current, instance, controls: values, sources: structuredClone(sources), phase: status?.phase || 'waiting', hostMode: status?.mode || '', message: status?.message || '', error };
            const nextSignature = JSON.stringify({ controls: values, sources: next.sources, phase: next.phase, hostMode: next.hostMode, message: next.message, error }); if (signature !== nextSignature) { signature = nextSignature; setView(next); }
            const current = latest.current; current.outputs({ currentValue: null, currentSeconds: clock?.seconds ?? null, currentDomain: domain ?? null, isPlaying: clock?.playing ?? false });
            const nextEvent = JSON.stringify([domain, clock ? Math.floor(clock.seconds) : null, clock?.playing, values?.sessionId]);
            if (clock && eventSignature !== nextEvent && !current.editing && current.events.enabled) { eventSignature = nextEvent; void current.events.emit('dataChange', { value: clock.seconds, data: { domain, clock, sessionId: values?.sessionId }, componentId: component.id }); }
        };
        const reportError = (reason: unknown, run: number) => {
            if (!alive(run)) return;
            error = reason instanceof Error ? reason.message : '工业时间读取失败';
            try { publish(run); } catch { setView({ key, epoch: visibilityEpoch.current, instance: runtime.getScene(), controls: null, sources: [], phase: 'waiting', hostMode: '', message: '', error }); }
        };
        const refresh = () => {
            if (disposed || document.hidden || !documentCurrent()) return Promise.resolve(false);
            if (pending?.epoch === generation) return pending.promise;
            const run = generation, cancel = new AbortController(); let attempt!: Promise<boolean>;
            attempt = (async () => {
                try { await wait(AbortSignal.any([abort.signal, cancel.signal])); assertCurrent(run); const expected = ensure(), response = await adapter!.execute({ action: 'inspect' }, { owner }); assertCurrent(run); if (runtime.getScene() !== expected) throw Error('生产场景已替换'); sources = response.sources.map(shortSource); confirmed = expected; lastRead = Date.now(); error = ''; publish(run); return true; }
                catch (reason) { if (!cancel.signal.aborted) reportError(reason, run); return false; }
                finally { if (pending?.promise === attempt) pending = null; }
            })(); pending = { epoch: run, cancel, promise: attempt }; return attempt;
        };
        const perform = async (action: string, work: (values: Controls) => Promise<unknown>) => {
            if (disposed || acting || !latest.current.active || !confirmed || !ready(generation) || runtime.getScene() !== confirmed) return false;
            const ticket = { epoch: generation }; acting = ticket; setBusy(true); error = '';
            const revision = interaction.current.revision, authorized = () => latest.current.active && interaction.current.revision === revision;
            try {
                if (!await refresh()) return false; assertCurrent(ticket.epoch); if (!authorized()) return false;
                const expected = ensure(), status = host()?.getStatus(), values = readControls();
                if (status?.phase !== 'ready' || !values) throw Error(status?.message || '工业运行尚未就绪');
                const result = await work(values); assertCurrent(ticket.epoch); if (!authorized()) return false; if (runtime.getScene() !== expected) throw Error('运行场景已替换，旧回执已取消');
                if (!await refresh()) return false; assertCurrent(ticket.epoch); if (!authorized()) return false; await latest.current.events.emit('controlSuccess', { action, data: result, componentId: component.id }); assertCurrent(ticket.epoch); return authorized();
            } catch (reason) { if (alive(ticket.epoch) && authorized()) { reportError(reason, ticket.epoch); await latest.current.events.emit('controlError', { action, message: error, componentId: component.id }); } return false; }
            finally { if (acting === ticket) acting = null; if (!disposed) setBusy(false); }
        };
        const operation = (command: IndustrialSessionCommand) => perform(command.type, async values => {
            const available = command.type === 'operations.rate' ? values.rates.find(item => item.command.type === command.type && 'rate' in command && item.value === command.rate) : command.type === 'operations.scenario' ? values.scenarios.find(item => item.command.type === command.type && 'scenario' in command && item.value === command.scenario) : values.actions[command.type];
            if (!available?.enabled) throw Error(available?.reason || '当前运行操作不可用');
            return host()!.command(command);
        });
        const productionCommand = (command: ProductionAction) => perform('production.' + command.action, async values => {
            const selected = sources.filter(item => !latest.current.option.productionRef || item.featureRef === latest.current.option.productionRef);
            if (selected.length !== 1 || !selected[0].status.ready) throw Error('请选择唯一且已就绪的 ProductionFlow 实例');
            const available = values.actions['production.' + command.action]; if (!available?.enabled) throw Error(available?.reason || '当前生产时间操作不可用');
            const canvas = latest.current.context?.document.editCanvasConfig;
            scope.industrialWorkbenches.takeOverIndustrialWorkbench({ businessProjectId: String(canvas?.projectId || ''), pageUid: String(canvas?.pageUid || ''), sceneRef: sceneId });
            return adapter!.execute({ ...command, featureRef: selected[0].featureRef }, { owner });
        });
        const owned: Client = { refresh, operation, production: productionCommand, flush: () => {
            if (disposed || document.hidden) return;
            if (latest.current.key !== key || readToken() !== actor || !documentCurrent()) { if (confirmed || sources.length || pending) invalidate(); return; }
            if (embedded?.readiness(sceneId) !== readiness || !readiness?.ready() || confirmed && runtime.getScene() !== confirmed) {
                if (confirmed || sources.length) invalidate();
                if (!pending && Date.now() - lastRead >= 1000) void refresh();
                return;
            }
            if (!confirmed) { if (!pending && Date.now() - lastRead >= 1000) void refresh(); return; }
            if (!acting || acting.epoch !== generation) { try { publish(); } catch { void refresh(); } if (Date.now() - lastRead >= 1000) void refresh(); }
        } }; client.current = owned;
        const onVisibility = () => { visibilityEpoch.current++; invalidate(); if (!document.hidden) void refresh(); };
        document.addEventListener('visibilitychange', onVisibility); setBusy(false); if (!document.hidden) void refresh();
        return () => {
            const sourceChanged = latest.current.context?.scope !== scope || latest.current.scene.runtime !== runtime || latest.current.scene.target?.id !== sceneId || latest.current.fingerprint !== fingerprint || latest.current.readiness !== readiness || latest.current.option.sceneRef !== option.sceneRef || latest.current.option.productionRef !== option.productionRef || authoredSource() !== authored || !latest.current.events.enabled || readToken() !== actor || instance && runtime.getScene() !== instance;
            disposed = true; generation++; abort.abort(); pending?.cancel.abort(); document.removeEventListener('visibilitychange', onVisibility);
            if (sourceChanged && adapter) { const previous = adapter; void previous.releaseOwner(owner).catch(reason => console.error('旧生产场景释放失败', reason)); }
            adapter?.dispose(); if (client.current === owned) client.current = null; if (invalidateRef.current === invalidate) invalidateRef.current = () => {};
        };
    }, [key]);
    useControlClock(enabled && visible, 250, () => client.current?.flush());
    const ready = enabled && current?.phase === 'ready' && Boolean(controls), allowed = (action: string) => active && ready && !busy && controls?.actions[action]?.enabled === true;
    const callbackCurrent = () => {
        const validSource = documentCurrent() && readToken() === actor;
        if (!validSource && liveKey.current === key && renderEpoch === visibilityEpoch.current) invalidateRef.current();
        return validSource && visible && !document.hidden && renderEpoch === visibilityEpoch.current && renderRevision === interaction.current.revision && liveKey.current === key && embedded?.readiness(scene.target?.id || '') === readiness && readiness?.ready() === true;
    };
    const message = option.dataMode === 'sample' ? '示例模式，不驱动场景或写入业务记录' : option.dataMode === 'pending' ? '请绑定工业场景并切换到已绑定模式' : !events.enabled ? '当前审核为只读，工业时间控制已暂停' : !visible ? '页面已隐藏，工业时间控制已暂停' : scene.message || (!ready ? current?.message || '等待工业运行状态' : current?.hostMode === 'sandbox' ? '本地演示 · 正式任务与巡视记录不可写' : controls?.operations.replay ? '运行回放只读 · 重新演示后恢复运行操作' : '');
    return { option, controls, clock, domain, sources: current?.sources || [], production, active, ready, busy, message, error: current?.error || '', allowed, refresh: () => callbackCurrent() ? client.current?.refresh() : Promise.resolve(false), operation: (command: IndustrialSessionCommand) => callbackCurrent() && active ? client.current?.operation(command) : Promise.resolve(false), productionCommand: (command: ProductionAction) => callbackCurrent() && active ? client.current?.production(command) : Promise.resolve(false), select: (productionRef: string) => { if (callbackCurrent() && active && !busy) context?.scope.events.updateOption(component.id, { productionRef }); } };
}
