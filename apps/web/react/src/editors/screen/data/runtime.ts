export interface DataResponse { data: unknown; response: unknown; updatedAt?: string }
export interface DataRequestPlan {
    key: string;
    interval: number;
    keepLastResult?: boolean;
    load: (signal: AbortSignal) => Promise<DataResponse>;
}
export interface DataRequestSnapshot {
    status: 'loading' | 'ready' | 'error';
    result: DataResponse | null;
    error: string;
    updatedAt: string;
}
interface Entry {
    plan: DataRequestPlan;
    users: Map<() => void, number>;
    snapshot: DataRequestSnapshot;
    controller: AbortController | null;
    timer: ReturnType<typeof setTimeout> | null;
}
const waiting: DataRequestSnapshot = Object.freeze({ status: 'loading', result: null, error: '', updatedAt: '' });

// 请求与定时器属于页面运行时，组件卸载只释放自己的订阅。
export function createPageDataRuntime(deferFirstLoad = false) {
    const entries = new Map<string, Entry>();
    const waitingRequests = new Set<(reason: string) => void>();
    let visible = true;
    const current = (entry: Entry) => entries.get(entry.plan.key) === entry;
    const notify = (entry: Entry) => { for (const listener of entry.users.keys()) listener(); };
    const stopTimer = (entry: Entry) => { if (entry.timer !== null) clearTimeout(entry.timer); entry.timer = null; };
    function schedule(entry: Entry) {
        stopTimer(entry);
        const intervals = [...entry.users.values()].filter(interval => interval > 0);
        if (!visible || !current(entry) || entry.controller || !intervals.length) return;
        entry.timer = setTimeout(() => { entry.timer = null; void load(entry); }, Math.min(...intervals));
    }
    async function load(entry: Entry) {
        if (!visible || !current(entry) || !entry.users.size || entry.controller) return;
        stopTimer(entry);
        const controller = new AbortController(); entry.controller = controller;
        entry.snapshot = { ...entry.snapshot, status: 'loading', error: '' }; notify(entry);
        try {
            const result = await entry.plan.load(controller.signal);
            if (controller.signal.aborted || !current(entry) || entry.controller !== controller) return;
            entry.snapshot = { status: 'ready', result, error: '', updatedAt: result.updatedAt ?? new Date().toISOString() }; notify(entry);
        } catch (reason) {
            if (controller.signal.aborted || !current(entry) || entry.controller !== controller) return;
            const message = reason instanceof Error ? reason.message : '数据加载失败';
            const last = entry.snapshot;
            entry.snapshot = entry.plan.keepLastResult && last.result
                ? { ...last, status: 'error', error: message + ' · 当前为上次成功数据（' + last.updatedAt + '）' }
                : { status: 'error', result: null, error: message, updatedAt: '' };
            notify(entry);
        } finally {
            if (entry.controller === controller) { entry.controller = null; schedule(entry); }
        }
    }
    function subscribe(plan: DataRequestPlan, listener: () => void) {
            let entry = entries.get(plan.key);
            if (!entry) {
                entry = { plan, users: new Map(), snapshot: waiting, controller: null, timer: null };
                entries.set(plan.key, entry);
            }
            const first = !entry.users.size;
            entry.users.set(listener, plan.interval);
            if (first && deferFirstLoad) queueMicrotask(() => { void load(entry); });
            else if (first) void load(entry);
            else schedule(entry);
            const owned = entry;
            return () => {
                owned.users.delete(listener);
                if (!owned.users.size) {
                    stopTimer(owned); owned.controller?.abort(); owned.controller = null;
                    if (current(owned)) entries.delete(plan.key);
                } else schedule(owned);
            };
    }
    return {
        snapshot(key: string): DataRequestSnapshot { return entries.get(key)?.snapshot || waiting; },
        subscribe,
        request(plan: DataRequestPlan, signal: AbortSignal): Promise<DataResponse> {
            return new Promise((resolve, reject) => {
                let release: (() => void) | undefined, settled = false;
                const finish = (error?: unknown, result?: DataResponse) => {
                    if (settled) return;
                    settled = true; waitingRequests.delete(dispose); signal.removeEventListener('abort', abort); release?.();
                    if (error !== undefined) reject(error); else resolve(result!);
                };
                const abort = () => finish(signal.reason ?? Error('请求已取消'));
                const dispose = (reason: string) => finish(Error(reason));
                if (signal.aborted) { abort(); return; }
                signal.addEventListener('abort', abort, { once: true }); waitingRequests.add(dispose);
                const existing = entries.get(plan.key), loading = Boolean(existing?.controller && existing.snapshot.status === 'loading');
                release = subscribe({ ...plan, interval: 0 }, () => {
                    const snapshot = entries.get(plan.key)?.snapshot;
                    if (snapshot?.status === 'ready') finish(undefined, snapshot.result!);
                    if (snapshot?.status === 'error') finish(Error(snapshot.error));
                });
                if (settled) { release(); return; }
                if (existing && !loading) void load(existing);
            });
        },
        refresh(key: string) { const entry = entries.get(key); if (entry) void load(entry); },
        setVisible(next: boolean) {
            if (visible === next) return;
            visible = next;
            for (const entry of entries.values()) {
                if (visible) void load(entry);
                else { stopTimer(entry); entry.controller?.abort(); entry.controller = null; }
            }
        },
        cancelPending(reason: string) {
            for (const cancel of waitingRequests) cancel(reason);
        },
        dispose() {
            for (const cancel of waitingRequests) cancel('页面数据运行时已释放');
            for (const entry of entries.values()) { stopTimer(entry); entry.controller?.abort(); entry.controller = null; }
            entries.clear();
        }
    };
}
export type PageDataRuntime = ReturnType<typeof createPageDataRuntime>;
