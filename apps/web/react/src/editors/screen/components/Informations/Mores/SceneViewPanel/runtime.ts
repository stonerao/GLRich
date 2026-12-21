import { cameraPanelGeometry } from './geometry';
import { emptyFeed, type FeedHandle, type FeedScene, type FeedService, type FeedSnapshot, type FeedSource, type FeedState } from './model';

interface Options {
    viewRef: string;
    getScene(): FeedScene | null | undefined;
    getElement(): HTMLElement | null;
    isCurrent(): boolean;
    onSubject(state: FeedState): void;
}

export class SceneFeedBinding {
    private service: FeedService | null = null;
    private handle: FeedHandle | null = null;
    private off: (() => unknown) | null = null;
    private active = false;
    private snapshot = emptyFeed();
    private listeners = new Set<() => void>();
    constructor(private options: Options) {}
    subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
    getSnapshot = () => this.snapshot;
    private publish(patch: Partial<FeedSnapshot>) {
        const next = { ...this.snapshot, ...patch };
        if (JSON.stringify(next) === JSON.stringify(this.snapshot)) return;
        this.snapshot = next;
        for (const listener of this.listeners) listener();
    }
    private current(service: FeedService) {
        return this.active && this.options.isCurrent() && this.service === service && !service.disposed && this.options.getScene()?.getRuntimeService('cameraFeeds') === service;
    }
    private accept(state: FeedState, emit: boolean) {
        const previous = this.snapshot.status?.subjectId;
        this.publish({ status: state });
        if (emit && previous !== state.subjectId && this.service && this.current(this.service)) this.options.onSubject(state);
    }
    private select(sources: FeedSource[]) {
        const service = this.service;
        if (!service || !this.current(service)) return;
        const selected = this.options.viewRef || (sources.length === 1 ? sources[0].viewRef : !sources.length && this.snapshot.status?.hasFrame ? this.snapshot.selected : '');
        if (!selected) {
            this.handle?.dispose(); this.handle = null;
            this.publish({ sources, selected: '', status: null });
            return;
        }
        if (!this.handle) {
            let measured: ReturnType<typeof cameraPanelGeometry> = null;
            const handle = service.registerView(selected, {
                getRect: () => {
                    const element = this.options.getElement();
                    measured = this.current(service) && this.handle === handle && element ? cameraPanelGeometry(element) : null;
                    return measured?.full || null;
                },
                getClipRect: () => this.current(service) && this.handle === handle ? measured?.clip || null : null,
                onState: state => { if (this.current(service) && this.handle === handle) this.accept(state, true); },
                onDiagnostic: diagnostic => { if (this.current(service) && this.handle === handle && this.snapshot.status) this.publish({ status: { ...this.snapshot.status, diagnostic } }); }
            });
            this.handle = handle;
        } else if (selected !== this.snapshot.selected) this.handle.select(selected);
        this.publish({ sources, selected, error: '' });
        this.accept(this.handle.getStatus(), false);
    }
    start() { this.active = true; this.refresh(); }
    refresh = (invalidate = false) => {
        if (!this.active || !this.options.isCurrent()) return;
        try {
            const service = this.options.getScene()?.getRuntimeService('cameraFeeds') as FeedService | undefined;
            if (!service || service.disposed) {
                this.release(); this.publish({ ...emptyFeed(), error: '目标场景尚未提供摄像头画面服务' });
                return;
            }
            if (this.service !== service) {
                this.release(); this.service = service;
                this.off = service.subscribe(sources => { if (this.current(service)) this.select(sources); });
            }
            this.select(service.getSources());
            if (invalidate) this.handle?.invalidate();
        } catch (reason) {
            this.release(); this.publish({ ...emptyFeed(), error: reason instanceof Error ? reason.message : '三维画面连接失败' });
        }
    };
    private release() {
        this.off?.(); this.off = null;
        this.handle?.dispose(); this.handle = null; this.service = null;
        this.publish({ ...emptyFeed() });
    }
    dispose() { this.active = false; this.release(); }
}
