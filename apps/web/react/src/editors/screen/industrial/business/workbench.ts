import { readToken } from '../../../../api/client';
import { fetchIndustrialAlarms, fetchIndustrialObservations, fetchIndustrialSessionHistory, fetchIndustrialSessions, type IndustrialActionRef, type IndustrialMutation, type IndustrialObservationRow, type IndustrialSessionSummary, type IndustrialTaskRow } from '../../../../api/industrial';
import type { IndustrialHost } from '../../w3d/industrial/host';
import { canonical, errorMessage, httpStatus, type IndustrialHostState } from '../../w3d/industrial/model';
import type { IndustrialEntry } from '../entry';
import { samplePanel, selectEntity, type IndustrialPanelKind, type IndustrialPanelOption } from './model';
import { TaskPages, TaskRecords, type RecordContext, type TaskFilters } from './paging';
import { IndustrialRequestQueue } from './requests';

type PanelData = ReturnType<typeof samplePanel>;
const empty = (): PanelData => ({ tasks: [], alarms: [], observations: [], entities: [], cameras: [] });
const contextKey = (state: IndustrialHostState | null) => canonical([state?.phase, state?.mode, state?.canWriteBusiness, state?.businessProjectId, state?.sessionId, state?.version, state?.sessionState?.generation, state?.sessionState?.configVersion, state?.sessionState?.businessDate]);
const selectionContext = (state: IndustrialHostState | null) => state?.businessProjectId && state.sessionId ? canonical([state.businessProjectId, state.sessionId, state.sessionState?.generation, state.sessionState?.configVersion]) : '';
const selectionMismatch = '所选对象不能唯一映射到当前业务来源，请从对象列表选择';
export interface WorkbenchBinding {
    sceneId: string; sourceKey: string; token: string; active: boolean; message: string;
    host: Pick<IndustrialHost, 'getStatus' | 'refresh' | 'historyContext' | 'resume'> | null;
}
interface WorkbenchState {
    data: PanelData; context: IndustrialHostState | null;
    entityRef: string; taskRef: string; requestedCameraRef: string; inspectorRef: string; inspectionRecordRef: string;
    loading: boolean; dataReady: boolean; busy: boolean; pending: boolean; error: string; notice: string;
    search: string; status: TaskFilters['status'];
    sessions: IndustrialSessionSummary[]; historySessionId: string; historyProjectId: string;
    historySummary: IndustrialSessionSummary | null; historyLoading: boolean; historyHostWritable: boolean;
}
type RequestMeta = { clientRequestId: string; expectedVersion: number; sessionId: string };
interface ResumeIntent { binding: string; sessionId: string; projectId: string; taskId?: string; authorized: boolean }
interface WorkbenchCallbacks {
    change: (patch: Record<string, unknown>) => void;
    emit: (trigger: string, value: Record<string, unknown>) => void;
    publishTask: (task: IndustrialTaskRow) => void;
    requestEntry: (entry: IndustrialEntry) => Promise<boolean>;
}

export class IndustrialWorkbench {
    private state: WorkbenchState = { data: empty(), context: null, entityRef: '', taskRef: '', requestedCameraRef: '', inspectorRef: '', inspectionRecordRef: '', loading: false, dataReady: false, busy: false, pending: false, error: '', notice: '', search: '', status: 'all', sessions: [], historySessionId: '', historyProjectId: '', historySummary: null, historyLoading: false, historyHostWritable: false };
    private option: IndustrialPanelOption;
    private binding: WorkbenchBinding | null = null;
    private key = '';
    private active = false;
    private generation = 0;
    private writing = 0;
    private sessionsRun = 0;
    private abort?: AbortController;
    private sessionsAbort?: AbortController;
    private queue: IndustrialRequestQueue | null = null;
    private resumeIntent: ResumeIntent | null = null;
    // 来源加载或业务操作期间只保留最新选择，避免对旧对象列表做匹配。
    private pendingSelection: { values: unknown[]; context: string; attemptedVersion?: number } | null = null;
    private loadedSelectionContext = '';
    private selectionDataVersion = 0;
    private selectionScheduled = false;
    private entryPending = false;
    private entrySequence = 0;
    private readonly listeners = new Set<() => void>();
    readonly pages: TaskPages;
    readonly records: TaskRecords;
    private snapshot;
    constructor(readonly componentId: string, readonly kind: IndustrialPanelKind, option: IndustrialPanelOption, private readonly callbacks: WorkbenchCallbacks) {
        this.option = option;
        this.pages = new TaskPages(() => this.pagesChanged(), () => this.resumeIntent?.taskId || this.state.taskRef);
        this.records = new TaskRecords(() => this.notify());
        this.snapshot = { ...this.state, pages: this.pages.getSnapshot(), records: this.records.getSnapshot() };
    }
    subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
    getSnapshot = () => this.snapshot;
    private notify() {
        this.snapshot = { ...this.state, pages: this.pages.getSnapshot(), records: this.records.getSnapshot() };
        for (const listener of this.listeners) listener();
    }
    private set(patch: Partial<WorkbenchState>) {
        this.state = { ...this.state, ...patch }; this.notify();
        if (this.pendingSelection && !this.selectionScheduled) {
            this.selectionScheduled = true;
            queueMicrotask(() => { this.selectionScheduled = false; this.flushSelection(); });
        }
    }
    start() { this.active = true; }
    stop() {
        this.active = false; this.generation++; this.writing++; this.sessionsRun++;
        this.entryPending = false; this.entrySequence++;
        this.abort?.abort(); this.sessionsAbort?.abort(); this.resumeIntent = null; this.pendingSelection = null; this.loadedSelectionContext = '';
        this.pages.stop(); this.records.stop(); this.key = '';
    }
    private current(key = this.key) { return this.active && this.key === key && this.binding?.token === readToken(); }
    configure(option: IndustrialPanelOption, binding: WorkbenchBinding) {
        const key = canonical([binding.sceneId, binding.sourceKey, binding.token, option.dataMode]);
        const reset = key !== this.key || binding.host !== this.binding?.host;
        const originChanged = option.origin !== this.option.origin;
        const previous = this.state.context, next = option.dataMode === 'bound' ? binding.host?.getStatus() || null : null;
        const nextSelectionContext = selectionContext(next);
        if (reset || option.interactionScope !== this.option.interactionScope || !option.followSelection || !binding.active ||
            this.pendingSelection?.context && nextSelectionContext && this.pendingSelection.context !== nextSelectionContext) this.pendingSelection = null;
        else if (originChanged && this.pendingSelection) delete this.pendingSelection.attemptedVersion;
        this.option = option; this.binding = binding;
        if (!this.active) return;
        if (reset || !binding.active) { this.entryPending = false; this.entrySequence++; }
        if (reset) {
            this.generation++; this.writing++; this.sessionsRun++; this.abort?.abort(); this.sessionsAbort?.abort();
            this.key = key; this.queue = null; this.resumeIntent = null; this.loadedSelectionContext = '';
            this.set({ data: empty(), context: next, entityRef: '', taskRef: '', requestedCameraRef: '', inspectorRef: '', inspectionRecordRef: '', busy: false, pending: false, dataReady: false, error: '', notice: '', sessions: [], historySessionId: '', historyProjectId: '', historySummary: null, historyLoading: false, historyHostWritable: false });
            this.callbacks.change({ currentTask: null, currentEntity: null });
        } else {
            if (originChanged) this.clearEntity();
            const identityChanged = canonical([previous?.sessionId, previous?.businessProjectId, previous?.sessionState?.generation, previous?.sessionState?.configVersion]) !== canonical([next?.sessionId, next?.businessProjectId, next?.sessionState?.generation, next?.sessionState?.configVersion]);
            if (identityChanged) { this.clearEntity(); this.set({ taskRef: '' }); this.callbacks.change({ currentTask: null }); }
            this.set({ context: next });
        }
        this.configurePages(); this.configureRecords();
        if (reset || originChanged || contextKey(previous) !== contextKey(next)) {
            if (!this.state.busy) void this.refresh();
        }
    }
    get remote() { const state = this.state.context; return this.option.dataMode === 'bound' && state?.phase === 'ready' && state.mode === 'remote' && Boolean(state.businessProjectId && state.sessionId); }
    get writable() { return this.current() && this.binding?.active === true && !this.state.historySessionId && this.remote && this.state.context?.canWriteBusiness === true; }
    get entities() { return this.state.data.entities.filter(entity => entity.origin === this.option.origin); }
    get entity() { return this.entities.find(entity => entity.ref === this.state.entityRef) || null; }
    get inspectionRecords() { return this.state.data.observations.filter(record => record.origin === this.option.origin && record.entityId === (this.entity?.taskEntityId || this.entity?.entityId) && (!this.state.inspectorRef || record.inspectorId === this.state.inspectorRef)); }
    get filteredTasks() { return this.state.data.tasks.filter(task => task.origin === this.option.origin && (this.state.status === 'all' || task.status === this.state.status) && `${task.title} ${task.owner} ${task.entityId}`.toLowerCase().includes(this.state.search.toLowerCase())); }
    get selectedTask() { return this.filteredTasks.find(task => task.id === this.state.taskRef) || null; }
    get businessDate() { return this.state.historySummary?.businessDate || this.state.context?.sessionState?.businessDate || ''; }
    get readonlyMessage() {
        if (this.state.historySessionId) return '正在只读查看来源会话的已保存记录；查看不会切换或控制会话';
        if (this.option.dataMode === 'pending') return '请选择已有三维场景并切换到绑定模式';
        if (this.option.dataMode === 'sample') return '示例展示，不写入业务记录';
        if (!this.binding?.sceneId) return this.binding?.message || '请绑定已有三维场景';
        if (!this.binding.active) return '组件当前为只读；请在预览或明确进入交互后操作';
        if (!this.writable) return this.state.context?.message || '当前为本地演示，正式业务记录不可写';
        return '';
    }
    get history() {
        return { sessions: this.state.sessions, selected: this.state.historySessionId, active: this.state.context?.sessionId || '', loading: this.state.historyLoading,
            busy: this.state.busy || this.state.pending, canResume: this.binding?.active === true && this.state.historyHostWritable && this.state.historySummary?.canResume === true,
            reason: !this.state.historyHostWritable ? '当前编辑演示只读；请在项目独立预览中恢复正式会话' : this.state.historySummary?.readonlyReason || '', configVersion: this.state.historySummary?.configVersion || '' };
    }
    allows(action: IndustrialActionRef, available: string[]) {
        return this.writable && this.state.dataReady && !this.state.loading && !this.state.busy && !this.state.pending &&
            !(this.kind === 'TaskWorkbench' && (this.pages.getSnapshot().loading || this.pages.getSnapshot().conflict)) && this.option.allowedActionRefs.includes(action) && available.includes(action);
    }
    private recordContext(): RecordContext | null {
        if (this.option.dataMode !== 'bound' || !this.binding?.sceneId) return null;
        const projectId = this.state.historySessionId ? this.state.historyProjectId : this.state.context?.businessProjectId,
            sessionId = this.state.historySessionId || this.state.context?.sessionId;
        if (!projectId || !sessionId || !this.state.historySessionId && !this.remote) return null;
        return { projectId, sessionId, view: this.state.historySessionId ? 'history' : 'current', binding: canonical([this.key, this.state.context?.sessionState?.generation, this.state.context?.sessionState?.configVersion, this.businessDate]) };
    }
    private configurePages() {
        const context = this.recordContext();
        this.pages.configure(this.kind === 'TaskWorkbench' && context ? { ...context, binding: canonical([context.binding, this.state.historySessionId ? null : this.state.context?.version]) } : null,
            { origin: this.option.origin, status: this.state.status, search: this.state.search }, this.binding?.token || '');
    }
    private configureRecords() { this.records.configure(this.selectedTask, this.recordContext(), this.binding?.token || ''); }
    private pagesChanged() {
        if (this.option.dataMode === 'bound' && this.kind === 'TaskWorkbench') {
            const page = this.pages.getSnapshot(); this.state = { ...this.state, data: { ...this.state.data, tasks: page.rows }, ...(this.state.historySessionId && page.page?.historySession ? { historySummary: page.page.historySession } : {}) };
        }
        if (this.active) this.configureRecords(); this.notify();
    }
    setFilters(patch: Partial<Pick<WorkbenchState, 'search' | 'status'>>) { this.set(patch); this.configurePages(); this.configureRecords(); }
    setOrigin(origin: IndustrialPanelOption['origin']) {
        if (origin === this.option.origin || this.state.busy || this.state.pending) return;
        if (this.pendingSelection) delete this.pendingSelection.attemptedVersion;
        this.resumeIntent = null; this.option = { ...this.option, origin }; this.callbacks.change({ origin }); this.clearEntity(); this.configurePages(); this.configureRecords();
    }
    private clearEntity() {
        this.set({ entityRef: '', requestedCameraRef: '', inspectorRef: '', inspectionRecordRef: '', notice: '' }); this.callbacks.change({ currentEntity: null });
    }
    chooseEntity(ref: string) {
        if (this.state.busy || this.state.pending) return;
        this.pendingSelection = null;
        this.applyEntity(ref);
    }
    private applyEntity(ref: string) {
        const found = this.entities.find(entity => entity.ref === ref);
        this.clearEntity(); this.set({ entityRef: found?.ref || '' }); this.callbacks.change({ currentEntity: found?.ref || null });
        if (found) this.callbacks.emit('dataChange', { value: found.ref, data: found, componentId: this.componentId });
    }
    chooseSelection(values: unknown[]) {
        if (!this.option.followSelection || !this.binding?.active) return;
        this.pendingSelection = { values: [...values], context: selectionContext(this.state.context) }; this.flushSelection();
    }
    private flushSelection() {
        const pending = this.pendingSelection;
        if (!pending) return;
        const context = selectionContext(this.state.context), live = this.option.dataMode === 'bound' ? this.binding?.host?.getStatus() || null : null, liveContext = selectionContext(live);
        if (pending.context && (context && pending.context !== context || liveContext && pending.context !== liveContext)) { this.pendingSelection = null; return; }
        const waitingForBoundSource = this.option.dataMode === 'bound' && (!this.remote || live?.phase !== 'ready' || live.mode !== 'remote' || !this.state.dataReady || !context || context !== liveContext || this.loadedSelectionContext !== context);
        if (!this.current() || !this.binding?.active || !this.option.followSelection || this.option.dataMode === 'pending' || this.state.historySessionId || this.state.loading || this.state.busy || this.state.pending || waitingForBoundSource) return;
        if (!pending.context && context) pending.context = context;
        if (pending.attemptedVersion === this.selectionDataVersion) return;
        const values = pending.values;
        const found = selectEntity(this.state.data.entities, this.option.origin, values);
        if (values.length && !found) {
            // 同一来源版本只提示一次，下一次读取或切换来源时再匹配。
            pending.attemptedVersion = this.selectionDataVersion;
            if (this.state.entityRef) this.applyEntity('');
            if (this.state.notice !== selectionMismatch) this.set({ notice: selectionMismatch });
            return;
        }
        this.pendingSelection = null;
        if ((found?.ref || '') !== this.state.entityRef) this.applyEntity(found?.ref || '');
        else if (this.state.notice === selectionMismatch) this.set({ notice: '' });
    }
    selectTask(id: string) {
        if (!this.binding?.active || this.state.busy || this.state.pending) return;
        this.resumeIntent = null; this.publishTask(id);
    }
    private publishTask(id: string) {
        const task = this.state.data.tasks.find(task => task.id === id); if (!task) return;
        if (!this.filteredTasks.some(item => item.id === id)) this.set({ search: '', status: 'all' });
        this.set({ taskRef: id }); this.callbacks.change({ currentTask: id }); this.configureRecords();
        this.callbacks.emit('dataChange', { value: id, data: task, componentId: this.componentId }); this.callbacks.publishTask(task);
    }
    setInspectionRecord(id: string) {
        const record = this.inspectionRecords.find(item => item.id === id);
        if (id && !record || this.state.busy || this.state.pending) return;
        this.set({ inspectionRecordRef: id, ...(record?.inspectorId ? { inspectorRef: record.inspectorId } : {}) });
    }
    setCamera(ref: string) { if (!this.state.busy && !this.state.pending && (!ref || this.state.data.cameras.some(camera => camera.id === ref))) this.set({ requestedCameraRef: ref }); }
    private async readContext(refresh: boolean) {
        const host = this.binding?.host, key = this.key;
        if (!host || this.option.dataMode !== 'bound') return null;
        const state = refresh ? await host.refresh() : host.getStatus();
        if (!this.current(key) || this.binding?.host !== host) throw Error('业务来源或账号已切换');
        this.set({ context: state });
        if (refresh && state.phase !== 'ready') throw Error(state.message || '业务会话尚未就绪');
        return state;
    }
    refresh = async () => {
        const run = ++this.generation, key = this.key, abort = new AbortController();
        this.abort?.abort(); this.abort = abort; this.loadedSelectionContext = ''; this.set({ loading: true, dataReady: false, error: '', notice: '' });
        const current = () => this.current(key) && run === this.generation;
        try {
            if (this.option.dataMode === 'pending') { this.set({ data: empty() }); return true; }
            if (this.option.dataMode === 'sample') { this.selectionDataVersion++; this.set({ data: samplePanel() }); this.configureRecords(); return true; }
            if (this.state.historySessionId) {
                if (this.kind === 'TaskWorkbench') { this.configurePages(); await this.pages.reload(); }
                else {
                    const result = await fetchIndustrialSessionHistory(this.state.historyProjectId, this.state.historySessionId, abort.signal);
                    if (!current()) return false;
                    this.set({ historySummary: result.session, data: { tasks: result.tasks, alarms: result.alarms, observations: result.observations, entities: [], cameras: [] } });
                }
                return current();
            }
            await this.readContext(false); if (!current()) return false;
            if (!this.remote) { this.set({ data: empty() }); this.configurePages(); this.configureRecords(); return false; }
            const projectId = this.state.context!.businessProjectId!, sessionId = this.state.context!.sessionId!;
            const expected = this.state.context!;
            const checkObservations = (result: Awaited<ReturnType<typeof fetchIndustrialObservations>>) => {
                const actual = result.session;
                if (!this.binding?.host || contextKey(this.binding.host.getStatus()) !== contextKey(expected) || actual.id !== sessionId || actual.businessProjectId !== projectId || actual.version !== expected.version || actual.state.generation !== expected.sessionState?.generation || actual.state.configVersion !== expected.sessionState?.configVersion) throw Error('业务会话版本尚未同步');
            };
            if (!this.queue || this.queue.projectId !== projectId || this.queue.sessionId !== sessionId) this.queue = new IndustrialRequestQueue(projectId, sessionId, this.componentId);
            this.set({ pending: Boolean(this.queue.pending) }); this.configurePages();
            if (this.kind === 'TaskWorkbench') {
                const [, observations] = await Promise.all([this.pages.reload(), fetchIndustrialObservations(projectId, sessionId, abort.signal)]);
                if (!current()) return false;
                checkObservations(observations);
                this.selectionDataVersion++; this.set({ data: { tasks: this.pages.getSnapshot().rows, alarms: [], entities: observations.entities, observations: observations.observations, cameras: observations.cameras }, dataReady: true });
                this.adoptResume();
            } else {
                const [alarms, observations] = await Promise.all([fetchIndustrialAlarms(projectId, sessionId, abort.signal), fetchIndustrialObservations(projectId, sessionId, abort.signal)]);
                if (!current()) return false;
                checkObservations(observations);
                this.selectionDataVersion++; this.set({ data: { tasks: [], alarms: alarms.alarms, entities: observations.entities, observations: observations.observations, cameras: observations.cameras }, dataReady: true });
            }
            this.loadedSelectionContext = selectionContext(this.state.context);
            if (this.state.entityRef && !this.entities.some(entity => entity.ref === this.state.entityRef)) this.clearEntity();
            this.configureRecords(); return true;
        } catch (cause) { if (current() && !abort.signal.aborted) this.set({ error: errorMessage(cause) }); return false; }
        finally { if (current()) this.set({ loading: false }); }
    };
    loadSessions = async () => {
        const host = this.binding?.host, key = this.key;
        if (!host || this.option.dataMode !== 'bound' || this.state.historyLoading) return;
        const run = ++this.sessionsRun, abort = new AbortController(); this.sessionsAbort?.abort(); this.sessionsAbort = abort;
        this.set({ historyLoading: true, error: '' });
        const current = () => this.current(key) && run === this.sessionsRun && host === this.binding?.host;
        try {
            const context = await host.historyContext(); if (!current()) return;
            const result = await fetchIndustrialSessions(context.businessProjectId, abort.signal); if (!current()) return;
            this.set({ sessions: result.sessions, historyProjectId: context.businessProjectId, historyHostWritable: context.canResumeHost });
        } catch (cause) { if (current() && !abort.signal.aborted) this.set({ error: errorMessage(cause) }); }
        finally { if (current()) this.set({ historyLoading: false }); }
    };
    selectHistory = async (id: string) => {
        if (this.state.busy || this.state.pending || id && !this.state.sessions.some(session => session.id === id)) return;
        this.resumeIntent = null; this.clearEntity(); this.set({ historySessionId: id, historySummary: this.state.sessions.find(session => session.id === id) || null, taskRef: '' });
        this.callbacks.change({ currentTask: null }); this.configurePages(); this.configureRecords(); await this.refresh();
    };
    resumeHistory = async (taskId?: string) => {
        const session = this.state.historySummary, host = this.binding?.host;
        if (!host || !session || !this.history.canResume || this.state.busy || this.state.pending) return;
        const intent: ResumeIntent = { binding: this.key, projectId: this.state.historyProjectId, sessionId: session.id, taskId, authorized: false }, writing = ++this.writing;
        this.resumeIntent = intent; this.set({ busy: true, error: '', notice: '' });
        const current = () => this.current(intent.binding) && writing === this.writing && this.resumeIntent === intent;
        try {
            const state = await host.resume(session.id, taskId); if (!current()) return;
            if (state.sessionId !== intent.sessionId || state.businessProjectId !== intent.projectId) throw Error('恢复回执与所选来源会话不一致');
            intent.authorized = true;
            const origin = this.state.data.tasks.find(task => task.id === taskId)?.origin;
            if (origin) { this.option = { ...this.option, origin }; this.callbacks.change({ origin }); }
            this.set({ context: state, historySessionId: '', historySummary: null, search: '', status: 'all' });
            await this.refresh(); if (!current()) return;
            if (!taskId) { this.resumeIntent = null; this.set({ notice: '已恢复本人来源会话及其固定配置；页面保存内容未变更' }); }
            await this.loadSessions();
        } catch (cause) { if (current()) { this.resumeIntent = null; this.set({ error: errorMessage(cause) }); } }
        finally { if (this.current(intent.binding) && writing === this.writing) this.set({ busy: false }); }
    };
    private adoptResume() {
        const intent = this.resumeIntent;
        if (!intent?.authorized || !intent.taskId || !this.current(intent.binding) || this.state.historySessionId || this.state.context?.sessionId !== intent.sessionId) return;
        const task = this.state.data.tasks.find(task => task.id === intent.taskId && task.originSessionId === intent.sessionId);
        if (!task) return;
        if (this.state.taskRef !== task.id) { this.publishTask(task.id); this.set({ notice: '已恢复本人来源会话、固定配置与所选任务；页面保存内容未变更' }); }
    }
    submit = async (build?: (meta: RequestMeta) => IndustrialMutation) => {
        if (!this.writable || this.state.busy || !this.queue || build && (this.state.pending || !this.state.dataReady || this.state.loading)) return false;
        const queue = this.queue, key = this.key, writing = ++this.writing;
        this.set({ busy: true, error: '', notice: '' });
        const current = () => this.current(key) && writing === this.writing && queue === this.queue;
        try {
            await this.readContext(true);
            if (!current() || this.state.context?.sessionId !== queue.sessionId || !this.writable) throw Error('业务会话已切换，请重新确认操作');
            const request = build ? build({ clientRequestId: crypto.randomUUID(), expectedVersion: this.state.context!.version!, sessionId: queue.sessionId }) : queue.pending;
            if (!request) throw Error('没有待重试的操作');
            if (build && !this.option.allowedActionRefs.includes(request.actionRef)) throw Error('当前面板已关闭此操作，请重新确认');
            const result = await queue.send(request);
            if (!current()) return true;
            this.set({ pending: false });
            let readback = false;
            try { await this.readContext(true); readback = await this.refresh(); }
            catch (cause) { if (current()) this.set({ error: errorMessage(cause) }); }
            if (!current()) return true;
            this.set({ notice: readback ? '操作已保存' : '操作已保存，列表回读失败；请刷新查看最新记录' });
            const changed = result.task || result.alarm || result.observation;
            this.callbacks.emit('actionSuccess', { value: changed?.id || '', actionRef: request.actionRef, data: changed, componentId: this.componentId }); return true;
        } catch (cause) {
            if (current()) {
                let message = errorMessage(cause);
                if (httpStatus(cause) === 409) { await this.readContext(true).catch(() => {}); if (current()) await this.refresh(); message += '；已更新会话，请核对后重新操作'; }
                if (current()) { this.set({ error: message }); this.callbacks.emit('actionError', { message, componentId: this.componentId }); }
            }
            return false;
        } finally { if (current()) this.set({ busy: false, pending: Boolean(queue.pending) }); }
    };
    canAcceptEntry(entry: IndustrialEntry) {
        const action = this.kind === 'TaskWorkbench' ? 'task.create' : 'observation.create', entity = this.state.data.entities.find(entity => entity.ref === entry.entityRef && entity.origin === entry.origin);
        return entry.sceneId === this.binding?.sceneId && entry.interactionScope === this.option.interactionScope && entry.actionRef === action && Boolean(this.binding.host && contextKey(this.binding.host.getStatus()) === contextKey(this.state.context) && entity && this.allows(action, entity.availableActions));
    }
    acceptEntry(entry: IndustrialEntry) {
        if (!this.canAcceptEntry(entry)) return false;
        this.resumeIntent = null; this.option = { ...this.option, origin: entry.origin }; this.callbacks.change({ origin: entry.origin }); this.chooseEntity(entry.entityRef);
        this.set({ inspectorRef: entry.inspectorRef || '', inspectionRecordRef: entry.inspectionRecordRef || '', requestedCameraRef: entry.cameraRef && this.state.data.cameras.some(camera => camera.id === entry.cameraRef) ? entry.cameraRef : '',
            ...(entry.actionRef === 'task.create' ? { taskRef: '' } : {}), notice: entry.actionRef === 'task.create' ? '已选择任务对象，请填写负责人、期限和说明' : '已选择巡视对象与摄像头，请填写结果和说明' });
        if (entry.actionRef === 'task.create') this.callbacks.change({ currentTask: null });
        this.configurePages(); this.configureRecords(); return true;
    }
    private observationTarget(observation: IndustrialObservationRow) {
        const matches = this.state.data.entities.filter(entity => entity.origin === observation.origin && entity.entityId === observation.entityId), exact = matches.find(entity => entity.ref === observation.entityId || entity.ref === observation.sourceRef);
        return exact || (matches.length === 1 ? matches[0] : null);
    }
    canCreateTaskFromRecord(observation: IndustrialObservationRow) { return !this.entryPending && this.writable && this.state.dataReady && !this.state.loading && !this.state.busy && !this.state.pending && this.observationTarget(observation)?.availableActions.includes('task.create') === true; }
    async createTaskFromRecord(id: string) {
        const record = this.state.data.observations.find(record => record.id === id), entity = record && this.observationTarget(record);
        if (!record || !entity || !this.canCreateTaskFromRecord(record) || !this.binding) return;
        const sequence = ++this.entrySequence, key = this.key, context = contextKey(this.state.context);
        this.entryPending = true; this.set({ notice: '正在打开任务工作台…' });
        let notice: string;
        try {
            const handled = await this.callbacks.requestEntry({ sceneId: this.binding.sceneId, interactionScope: this.option.interactionScope, actionRef: 'task.create', origin: record.origin, entityRef: entity.ref, inspectionRecordRef: id, ...(record.inspectorId ? { inspectorRef: record.inspectorId } : {}) });
            notice = handled ? '已关联所选巡视记录，请在任务工作台填写派单内容' : '请在同一联动组配置唯一可用的任务工作台';
        } catch (reason) { notice = reason instanceof Error ? reason.message : '任务工作台打开失败'; }
        if (this.entrySequence !== sequence) return;
        this.entryPending = false;
        if (this.current(key) && this.binding?.active && contextKey(this.state.context) === context) this.set({ notice });
        else this.notify();
    }
}
