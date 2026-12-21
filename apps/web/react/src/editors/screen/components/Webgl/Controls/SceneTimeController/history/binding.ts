import type { HistoryFrame } from '../model';

interface TimeState { mode: 'live' | 'history'; at: number | null; owner: string | null }
interface Target { config: { id?: string; maxEntities?: number }; name: string; getTimeState(): TimeState; showHistoricalSnapshot(owner: string, at: number, entities: HistoryFrame['entities']): unknown; resumeLive(owner: string): unknown }
export interface TimeSource extends TimeState { ref: string; name: string; maxEntities?: number }
interface Options { getScene(): any; isCurrent(): boolean; trackerRef: string; onCleanupError(message: string): void }
interface Snapshot { sources: TimeSource[]; selected: string; appliedAt: number | null; busy: boolean; error: string; applyFailed: boolean }
const ref = (target: Target) => String(target.config?.id || target.name);

export class HistoryBinding {
    private owner = 'react-history:' + crypto.randomUUID();
    private active = false;
    private desired: HistoryFrame | null = null;
    private applied: HistoryFrame | null = null;
    private owned: Target | null = null;
    private sequence = 0;
    private chain = Promise.resolve();
    private listeners = new Set<() => void>();
    private snapshot: Snapshot = { sources: [], selected: '', appliedAt: null, busy: false, error: '', applyFailed: false };
    constructor(private options: Options) {}
    getSnapshot = () => this.snapshot;
    subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
    private publish(patch: Partial<Snapshot>) { const next = { ...this.snapshot, ...patch }; if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return; this.snapshot = next; for (const listener of this.listeners) listener(); }
    private async release() {
        const previous = this.owned;
        if (!previous) return;
        if (previous.getTimeState().owner === this.owner) {
            const result = await previous.resumeLive(this.owner);
            if (result === false) throw Error('恢复实时失败');
        }
        if (this.owned === previous) { this.owned = null; this.applied = null; }
    }
    start() { this.active = true; this.update(null); }
    update(frame: HistoryFrame | null) {
        this.desired = frame;
        const run = ++this.sequence;
        this.publish({ busy: true });
        // 拖动期间只提交最新快照，旧操作结束后仍保留最后一次输入。
        this.chain = this.chain.then(async () => {
            if (!this.active || !this.options.isCurrent() || run !== this.sequence) return;
            const scene = this.options.getScene(), components: Target[] = [...(scene?.componentManager?.components || scene?.components || new Map()).values()];
            const targets = components.filter(item => typeof item.showHistoricalSnapshot === 'function' && typeof item.resumeLive === 'function' && typeof item.getTimeState === 'function');
            const matches = targets.filter(item => !this.options.trackerRef || [ref(item), item.name].includes(this.options.trackerRef)), target = matches.length === 1 ? matches[0] : null;
            if (this.owned && (!frame || this.owned !== target)) await this.release();
            if (!this.active || !this.options.isCurrent() || run !== this.sequence) return;
            this.publish({ sources: targets.map(item => ({ ref: ref(item), name: item.name, maxEntities: item.config.maxEntities, ...item.getTimeState() })), selected: target ? ref(target) : '', error: '', applyFailed: false, appliedAt: this.owned === target ? this.snapshot.appliedAt : null });
            if (!frame) return;
            if (!target) throw Error(matches.length > 1 ? '请绑定唯一的历史实体跟踪目标' : '目标场景需要支持历史快照的实体跟踪组件');
            if (this.applied !== frame || this.owned !== target || target.getTimeState().owner !== this.owner || target.getTimeState().at !== frame.at) {
                this.owned = target;
                const result = await target.showHistoricalSnapshot(this.owner, frame.at, frame.entities);
                if (result === false) throw Error('历史快照应用失败');
                if (!this.active || !this.options.isCurrent() || this.options.getScene() !== scene) { await this.release(); return; }
                this.applied = frame;
            }
            if (run === this.sequence) this.publish({ appliedAt: frame.at });
        }).catch(async reason => {
            const applyFailed = Boolean(this.owned);
            try { await this.release(); } catch (error) { this.options.onCleanupError(error instanceof Error ? error.message : String(error)); }
            if (this.active && run === this.sequence) this.publish({ appliedAt: null, applyFailed, error: reason instanceof Error ? reason.message : '历史快照同步失败' });
        }).finally(() => { if (this.active && run === this.sequence) this.publish({ busy: false }); });
    }
    refresh() { if (this.active && !this.snapshot.busy) this.update(this.desired); }
    settled() { return this.chain; }
    dispose() {
        this.active = false; this.sequence++;
        return this.chain.then(() => this.release()).catch(reason => { this.options.onCleanupError(reason instanceof Error ? reason.message : String(reason)); });
    }
}
