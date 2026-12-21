import { readToken } from '../../../../api/client';
import { fetchIndustrialTaskPage, fetchIndustrialTaskRecords, type IndustrialTaskPage, type IndustrialTaskPageQuery, type IndustrialTaskRow } from '../../../../api/industrial';
import { errorMessage, httpStatus } from '../../w3d/industrial/model';

export interface RecordContext { projectId: string; sessionId: string; view: 'current' | 'history'; binding: string }
export type TaskFilters = Pick<IndustrialTaskPageQuery, 'origin' | 'status' | 'search'>;
interface TasksState { rows: IndustrialTaskRow[]; page: IndustrialTaskPage | null; loading: boolean; error: string; conflict: boolean }

export class TaskPages {
    private state: TasksState = { rows: [], page: null, loading: false, error: '', conflict: false };
    private context: RecordContext | null = null;
    private filters: TaskFilters = { origin: 'operations', status: 'all', search: '' };
    private token = '';
    private key = '';
    private run = 0;
    private abort?: AbortController;
    private first?: Promise<boolean>;
    private failedAfter?: string;
    private tasks: IndustrialTaskRow[] = [];
    constructor(private readonly changed: () => void, private readonly focus: () => string) {}
    getSnapshot = () => this.state;
    configure(context: RecordContext | null, filters: TaskFilters, token: string) {
        const key = context ? JSON.stringify([context, filters, token]) : '';
        this.context = context; this.filters = filters; this.token = token;
        if (key === this.key) return;
        this.reset(key);
        if (key) void this.reload();
    }
    private set(patch: Partial<TasksState>) { this.state = { ...this.state, ...patch }; this.changed(); }
    private reset(key: string) {
        this.run++; this.abort?.abort(); this.abort = undefined; this.first = undefined;
        this.key = key; this.failedAfter = undefined; this.tasks = [];
        this.set({ rows: [], page: null, loading: false, error: '', conflict: false });
    }
    stop() { this.context = null; this.reset(''); }
    private async load(after?: string) {
        const scope = this.context, key = this.key;
        if (!scope || !key || readToken() !== this.token || after && (this.state.loading || this.state.conflict)) return false;
        const run = ++this.run, abort = new AbortController();
        this.abort?.abort(); this.abort = abort; this.set({ loading: true, error: '', conflict: false });
        const current = () => run === this.run && key === this.key && readToken() === this.token;
        try {
            const focusTaskId = this.focus(), result = await fetchIndustrialTaskPage(scope.projectId, scope.sessionId, {
                view: scope.view, ...this.filters, limit: 50, ...(after ? { after } : {}), ...(focusTaskId ? { focusTaskId } : {})
            }, abort.signal);
            if (!current()) return false;
            this.tasks = after ? [...new Map([...this.tasks, ...result.tasks].map(task => [task.id, task])).values()] : result.tasks;
            const rows = result.focusedTask && !this.tasks.some(task => task.id === result.focusedTask!.id) ? [...this.tasks, result.focusedTask] : this.tasks;
            this.failedAfter = undefined; this.set({ rows, page: result }); return true;
        } catch (cause) {
            if (!abort.signal.aborted && current()) { this.failedAfter = after; this.set({ error: errorMessage(cause), conflict: httpStatus(cause) === 409 }); }
            return false;
        } finally {
            if (current()) { this.abort = undefined; this.set({ loading: false }); }
        }
    }
    reload = () => {
        if (!this.key) return Promise.resolve(false);
        if (this.first) return this.first;
        const request = this.load(); this.first = request;
        void request.finally(() => { if (this.first === request) this.first = undefined; }); return request;
    };
    loadMore = () => this.state.page?.nextAfter ? this.load(this.state.page.nextAfter) : Promise.resolve(false);
    retry = () => this.failedAfter ? this.load(this.failedAfter) : this.reload();
}

interface RecordsState { items: IndustrialTaskRow['records']; total: number; before: string | null; loading: boolean; error: string; conflict: boolean }
export class TaskRecords {
    private state: RecordsState = { items: [], total: 0, before: null, loading: false, error: '', conflict: false };
    private context: RecordContext | null = null;
    private selected: IndustrialTaskRow | null = null;
    private token = '';
    private key = '';
    private run = 0;
    private abort?: AbortController;
    private failedBefore?: string;
    constructor(private readonly changed: () => void) {}
    getSnapshot = () => this.state;
    configure(task: IndustrialTaskRow | null, context: RecordContext | null, token: string) {
        const key = task?.recordsPaged && context ? JSON.stringify([context, task.id, task.version, task.recordTotal, token]) : JSON.stringify([task?.id, task?.records, token]);
        this.context = context; this.selected = task; this.token = token;
        if (key === this.key) return;
        this.run++; this.abort?.abort(); this.abort = undefined; this.key = key; this.failedBefore = undefined;
        this.set({ items: task?.recordsPaged ? [] : task?.records || [], total: task?.recordsPaged ? task.recordTotal || 0 : task?.records.length || 0, before: null, loading: false, error: '', conflict: false });
        if (task?.recordsPaged && context) void this.load();
    }
    private set(patch: Partial<RecordsState>) { this.state = { ...this.state, ...patch }; this.changed(); }
    stop() { this.run++; this.abort?.abort(); this.abort = undefined; this.key = ''; this.context = null; this.selected = null; }
    private async load(before?: string) {
        const task = this.selected, scope = this.context, key = this.key;
        if (!scope || !task?.recordsPaged || this.state.loading || readToken() !== this.token) return false;
        const run = ++this.run, abort = new AbortController(); this.abort = abort;
        this.set({ loading: true, error: '', conflict: false });
        const current = () => run === this.run && key === this.key && readToken() === this.token;
        try {
            const result = await fetchIndustrialTaskRecords(scope.projectId, scope.sessionId, task.id, { view: scope.view, taskVersion: task.version, limit: 200, ...(before ? { before } : {}) }, abort.signal);
            if (!current()) return false;
            this.failedBefore = undefined; this.set({ items: before ? [...result.items, ...this.state.items] : result.items, total: result.total, before: result.nextBefore }); return true;
        } catch (cause) {
            if (!abort.signal.aborted && current()) { this.failedBefore = before; this.set({ error: errorMessage(cause), conflict: httpStatus(cause) === 409 }); }
            return false;
        } finally {
            if (current()) { this.abort = undefined; this.set({ loading: false }); }
        }
    }
    loadOlder = () => this.state.before && !this.state.conflict ? this.load(this.state.before) : Promise.resolve(false);
    retry = () => !this.state.conflict ? this.load(this.failedBefore) : Promise.resolve(false);
}
