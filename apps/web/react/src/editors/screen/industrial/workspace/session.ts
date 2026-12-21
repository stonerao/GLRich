import { createValueSignal, walkComponents, type DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import type { IndustrialEntry } from '../entry';
import { WorkspaceController } from './controller';
import { createWorkspaceState, type WorkspaceDependencies } from './model';
import type { IndustrialWorkspace } from './registry';

export function createWorkspaceSession(id: string, deps: WorkspaceDependencies, emit: (trigger: string, data: DataRecord) => void) {
    const state = createWorkspaceState(deps.option()), version = createValueSignal(0), manualAbort = new AbortController();
    const owner = deps.workbenches.createIndustrialWorkbenchUIOwner(id), manual = { owner, signal: manualAbort.signal };
    const outputs = deps.overlays.createOwner(); let disposed = false, generation = 0, interactionAbort = new AbortController(), registrations: (() => void)[] = [], registrationKey = '', entryAbort: AbortController | null = null;
    let processes: NonNullable<typeof state.data>['processes'] = [];
    const scoped = <T extends { signal: AbortSignal }>(options: T): T => ({ ...options, signal: AbortSignal.any([options.signal, interactionAbort.signal]) });
    let entryLease: { workspace: IndustrialWorkspace; role: string; releases: Array<() => void> } | null = null;
    const releaseEntryLease = () => { const previous = entryLease; entryLease = null; previous?.releases.forEach(release => release()); };
    const trend = () => {
        const value = state.workspace === 'dashboard' ? state.data?.dashboard?.trend : state.details?.trend;
        return value ? { name: value.name, unit: value.unit, domain: state.workspace, axisType: 'axisType' in value ? value.axisType : undefined, dayChange: 'dayChange' in value ? value.dayChange : null } : null;
    };
    const controller = new WorkspaceController(state, { ...deps, changed });
    function getState() {
        const ready = controller.ready();
        return { ...(ready ? controller.getReferences() : { productionRef: '', trackerRef: '', patrolRef: '', cameraRef: '' }), days: state.days, busy: state.busy, trend: ready ? trend() : null, dashboardMetricRef: state.dashboardMetricRef, dashboardDays: state.dashboardDays, dashboardSeries: { ...state.dashboardSeries }, ready, workspace: state.workspace, process: state.process, feature: state.feature, date: state.date, selectedId: ready ? state.selectedId : '', selectedOrigin: state.workspace === 'operations' ? 'operations' : 'business', features: ready ? state.data?.features || [] : [], processes: ready ? state.data?.processes || [] : [], panels: { ...state.activePanels }, cadActive: state.cadActive, dialog: state.dialog, sceneOnly: state.sceneOnly, tour: { ...state.tour }, favorites: ready ? [...state.favorites] : [], error: state.error, pending: !ready,
            ui: { keyword: state.keyword, area: state.area, category: state.category, onlyIssues: state.onlyIssues, inspectionKind: state.inspectionKind, mode: ready ? state.context?.mode : undefined, clock: ready ? state.controls?.controls?.operations : undefined, scenario: ready ? state.controls?.controls?.operationsScenario : undefined, selected: ready ? state.details?.entity || null : null } };
    }
    function register() {
        const scope = deps.scope();
        if (state.data) processes = state.data.processes;
        const key = JSON.stringify([scope, processes.map(process => process.ref), deps.option().process]); if (key === registrationKey) return;
        registrationKey = key; registrations.forEach(stop => stop()); registrations = []; if (!scope) return;
        const entries: { workspace: IndustrialWorkspace; process?: string }[] = [{ workspace: 'operations' }, { workspace: 'dashboard' }, { workspace: 'production' }, ...processes.map(process => ({ workspace: 'business' as const, process: process.ref }))];
        for (const entry of entries) registrations.push(deps.workbenches.registerIndustrialWorkbench({ ...scope, ...entry, id: `${id}:${entry.workspace}:${entry.process || ''}`,
            getState: () => ({ ...getState(), active: state.workspace === entry.workspace && (!entry.process || entry.process === state.process), default: entry.workspace === 'business' && entry.process === deps.option().process }),
            getObjects: () => controller.ready() && state.workspace === entry.workspace && (!entry.process || entry.process === state.process) ? controller.getObjects() : [],
            ...(['business', 'operations'].includes(entry.workspace) ? { isObjectVisible: (ref: string) => controller.ready() && controller.isObjectVisible(ref), setObjectVisible: (ref: string, visible: boolean) => { if (!controller.ready()) throw Error('工作台尚未就绪'); return controller.setObjectVisible(ref, visible); } } : {}),
            ready: () => controller.ready(), activate: options => perform('workspace', () => controller.activate(entry.workspace, entry.process, scoped(options)), false),
            execute: (action, params, options) => perform(action, () => controller.execute(action, params, scoped(options)), false),
            executeUI: (action, params, options) => perform(action, () => action === 'ui_operations_scenario' ? controller.changeCommand({ type: 'operations.scenario', scenario: params.scenario }, true, scoped(options).signal) : controller.execute(action, params, scoped(options)), true),
            releaseOwner: owner => controller.releaseOwner(owner)
        }));
    }
    function changed() {
        if (disposed) return;
        if (entryLease && (entryLease.workspace !== state.workspace || entryLease.role !== state.dialog)) releaseEntryLease();
        register(); if (controller.ready()) outputs.set(id, 'option', 'currentEntity', state.selectedId || null); else outputs.release(id, 'option', 'currentEntity');
        version.value++; deps.workbenches.notifyIndustrialWorkbenchChanged(); deps.changed();
    }
    async function perform<T>(action: string, work: () => Promise<T>, claim = true): Promise<T> {
        manualAbort.signal.throwIfAborted(); if (!controller.ready()) throw Error('工作台尚未就绪'); if (state.busy) throw Error('工作台正在处理上一操作，请稍候');
        const started = generation;
        const scope = deps.scope(); if (claim && scope) deps.workbenches.takeOverIndustrialWorkbench(scope);
        if (!['set_tour', 'step_tour'].includes(action)) controller.stopTours(owner);
        state.busy = true; state.error = ''; state.notice = ''; changed();
        try { const value = await work(); manualAbort.signal.throwIfAborted(); if (started !== generation || !controller.ready()) throw Error('工作台已切换或暂停，请重新操作'); emit('controlSuccess', { action, data: value, componentId: id }); return value; }
        catch (reason) { if (!disposed && started === generation && deps.current?.() !== false) { state.error = reason instanceof Error ? reason.message : '工作台操作失败'; emit('controlError', { action, message: state.error, componentId: id }); } throw reason; }
        finally { state.busy = false; changed(); }
    }
    async function openEntry(entry: IndustrialEntry, signal: AbortSignal) {
        signal.throwIfAborted();
        const abort = new AbortController(), actor = readToken();
        const cancel = () => abort.abort(new Error('业务入口已取消或等待超时'));
        signal.addEventListener('abort', cancel, { once: true });
        manualAbort.signal.addEventListener('abort', cancel, { once: true });
        const timer = setTimeout(cancel, 15000);
        try {
            return await perform('business_entry', async () => {
                entryAbort = abort;
                const expected = state.context;
                const identity = (value: typeof expected) => JSON.stringify([value?.businessProjectId, value?.sessionId, value?.sessionState?.generation, value?.sessionState?.configVersion]);
                if (expected?.phase !== 'ready' || expected.mode !== 'remote' || !expected.canWriteBusiness || !expected.businessProjectId || !expected.sessionId) throw Error('当前业务会话无权打开填写入口');
                const check = async () => {
                    abort.signal.throwIfAborted();
                    if (readToken() !== actor) throw Error('登录状态已变化，请重新打开业务入口');
                    const result = await deps.request({ operation: 'industrial', industrial: { action: 'status' }, signal: abort.signal });
                    const actual = result.value as typeof expected;
                    if (!result.success || actual?.phase !== 'ready' || actual.mode !== 'remote' || !actual.canWriteBusiness || identity(actual) !== identity(expected)) throw Error('业务会话或权限已变化，请重新打开入口');
                };
                await check();
                const options = { owner, signal: abort.signal }, workspace = entry.origin === 'operations' ? 'operations' : 'business';
                if (state.workspace !== workspace || state.cadActive) await controller.activate(workspace, state.process, options);
                await check();
                const role = entry.actionRef === 'task.create' ? 'task' : 'observations';
                const ids = await controller.execute('set_panel', { panel: role, opened: true }, options) as string[];
                await check();
                const kind = entry.actionRef === 'task.create' ? 'TaskWorkbench' : 'BusinessActionPanel';
                const roots = deps.components().filter(component => ids.includes(component.id));
                const forms = [...new Map([...walkComponents(roots)].filter(component => (component.key || component.chartConfig?.key) === kind).map(component => [component.id, component])).values()];
                const targets = new Set(forms.map(component => component.id));
                if (!targets.size) throw Error('工作台绑定中没有对应的业务填写组件');
                releaseEntryLease();
                const lease: { workspace: IndustrialWorkspace; role: string; releases: Array<() => void> } = { workspace, role, releases: [] }; entryLease = lease;
                let delivered = false;
                try {
                    for (const form of forms) lease.releases.push(deps.nativeControls.request(form.id, String(form.option.sceneRef || ''), manualAbort.signal));
                    while (true) {
                        await check();
                        if (deps.industrialEntries.request(entry, targets)) { delivered = true; return true; }
                        await new Promise<void>((resolve, reject) => {
                            const done = () => { abort.signal.removeEventListener('abort', stopped); resolve(); };
                            const tick = setTimeout(done, 50);
                            const stopped = () => { clearTimeout(tick); reject(abort.signal.reason); };
                            abort.signal.addEventListener('abort', stopped, { once: true });
                            if (abort.signal.aborted) stopped();
                        });
                    }
                } finally { if (!delivered && entryLease === lease) releaseEntryLease(); }
            });
        } finally {
            if (entryAbort === abort) entryAbort = null;
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
            manualAbort.signal.removeEventListener('abort', cancel);
        }
    }
    register();
    return { state, controller, getState, subscribe: version.subscribe, getSnapshot: version.getSnapshot, manual, changed,
        refresh: (force = false) => state.busy && !force ? Promise.resolve() : controller.refresh(),
        suspend() { generation++; interactionAbort.abort(new Error('工作台已暂停')); interactionAbort = new AbortController(); entryAbort?.abort(new Error('工作台已暂停')); releaseEntryLease(); controller.invalidate(); },
        execute: (action: string, params: Record<string, any> = {}) => perform(action, () => controller.execute(action, params, scoped(manual))),
        select: (ref: string) => perform('select_object', () => controller.select(ref, scoped(manual))),
        activate: (workspace: IndustrialWorkspace, process?: string) => perform('workspace', () => controller.activate(workspace, process, scoped(manual))),
        command: (command: Record<string, any>) => perform(command.type, () => controller.changeCommand(command, true, scoped(manual).signal)),
        openEntry, cancelOpenEntry: () => entryAbort?.abort(new Error('业务面板已关闭')),
        async applyRoute(query: URLSearchParams) {
            if (!controller.ready() || state.busy) return false;
            const workspace = query.get('workspace') || deps.option().defaultWorkspace || 'operations';
            if (!['operations', 'business', 'dashboard', 'production'].includes(workspace)) throw Error('URL 工作区不存在');
            await perform('route', async () => {
                const options = scoped(manual);
                await controller.activate(workspace as IndustrialWorkspace, workspace === 'business' ? query.get('process') || deps.option().process : undefined, options, false);
                const date = query.get('date'), feature = query.get('feature'), entity = query.get('entityId');
                if (date && date !== state.date) await controller.changeCommand({ type: 'business.date', date }, false, options.signal);
                if (feature && feature !== state.feature) await controller.execute('set_feature', { feature }, options, false);
                if (entity && entity !== state.selectedId) await controller.select(entity, options, false);
                else if (!entity && state.selectedId) { state.selectedId = ''; state.details = null; await controller.refresh(); }
            });
            return true;
        },
        dispose() {
            if (disposed) return; disposed = true; interactionAbort.abort(); releaseEntryLease(); manualAbort.abort(); controller.releaseOwner(owner); controller.dispose();
            registrations.forEach(stop => stop()); registrations = []; outputs.dispose();
        }
    };
}
export type WorkspaceSession = ReturnType<typeof createWorkspaceSession>;
