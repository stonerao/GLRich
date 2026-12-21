export interface W3DRelease {
    id: string; versionNo: number; versionName: string; versionRemark?: string | null;
    isCurrentPublished: boolean | number; createdAt?: string | null;
}
export interface W3DReleaseProject { draftRevision?: number; draftUpdatedAt?: string | null; updatedAt?: string | null; publishTime?: string | null }
export interface W3DReleaseHost {
    project(projectId: string, signal: AbortSignal): Promise<W3DReleaseProject>;
    list(projectId: string, signal: AbortSignal): Promise<W3DRelease[]>;
    create(request: { projectId: string; versionRemark?: string; publishNow: boolean; expectedRevision?: number }, signal: AbortSignal): Promise<W3DRelease>;
    publish(request: { projectId: string; releaseId: string }, signal: AbortSignal): Promise<unknown>;
    restore(request: { projectId: string; releaseId: string; expectedRevision?: number }, signal: AbortSignal): Promise<unknown>;
    reload(request: { projectId: string; reason: 'release-created-and-published' | 'restore-draft'; release: W3DRelease }): unknown | Promise<unknown>;
}
export type W3DReleaseCommand = { type: 'create_release'; versionRemark?: string; publishNow: boolean }
    | { type: 'publish_release' | 'restore_release'; releaseId: string; expectedRevision?: number };
export interface W3DReleaseState { loading: boolean; busy: boolean; project: W3DReleaseProject | null; releases: W3DRelease[]; error: string; notice: string }

export const isPublishedRelease = (release: W3DRelease) => Number(release.isCurrentPublished) === 1;
export function releaseTimestamp(value?: string | null): number { const time = value ? new Date(value).getTime() : 0; return Number.isFinite(time) ? time : 0; }
export function formatReleaseDate(value?: string | null): string {
    if (!value) return '未发布';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '未发布';
    return date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function releaseSummary(state: W3DReleaseState, dirty: boolean) {
    const project = state.project;
    const draftTime = releaseTimestamp(project?.draftUpdatedAt || project?.updatedAt), publishedTime = releaseTimestamp(project?.publishTime);
    const changed = dirty || (publishedTime ? draftTime > publishedTime : Boolean(draftTime));
    return { current: state.releases.find(isPublishedRelease)?.versionName || '未发布', latest: state.releases[0]?.versionName || '暂无', changed,
        draft: dirty ? '编辑器内有未保存修改' : changed ? '草稿有未发布更新' : '草稿与线上一致', publishedAt: formatReleaseDate(project?.publishTime) };
}

export function createReleaseController({ projectId, host, save, isDirty, getDraftRevision }: {
    projectId: string; host: W3DReleaseHost; save(): Promise<void>; isDirty(): boolean; getDraftRevision?(): number;
}) {
    let active = true, state: W3DReleaseState = { loading: true, busy: false, project: null, releases: [], error: '', notice: '' };
    let read: AbortController | null = null, write: AbortController | null = null;
    const listeners = new Set<() => void>();
    const update = (patch: Partial<W3DReleaseState>) => { if (active) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); } };
    const load = async () => {
        if (!active) return;
        read?.abort(); const request = new AbortController(); read = request;
        const current = () => active && read === request && !request.signal.aborted;
        update({ loading: true, error: '' });
        try {
            const [project, releases] = await Promise.all([host.project(projectId, request.signal), host.list(projectId, request.signal)]);
            if (current()) update({ project, releases });
        } catch (reason) { if (current()) update({ error: reason instanceof Error ? reason.message : '加载版本信息失败' }); }
        finally { if (current()) update({ loading: false }); }
    };
    const execute = async (command: W3DReleaseCommand): Promise<boolean> => {
        if (!active || state.busy) return false;
        const request = new AbortController(); write = request;
        const current = () => active && write === request && !request.signal.aborted;
        const loadedRevision = state.project?.draftRevision;
        let committed = false;
        update({ busy: true, error: '', notice: '' });
        try {
            if (command.type === 'create_release') {
                await save();
                if (!current()) return false;
                if (isDirty()) throw new Error('保存期间又有新修改，请保存后重新创建版本');
                const expectedRevision = getDraftRevision?.() ?? loadedRevision;
                const release = await host.create({ projectId, versionRemark: command.versionRemark?.trim() || undefined, publishNow: command.publishNow, expectedRevision }, request.signal);
                if (!current()) return false;
                committed = true;
                update({ notice: command.publishNow ? '版本已创建并发布' : '版本已创建' });
                await load();
                if (command.publishNow && current()) await host.reload({ projectId, reason: 'release-created-and-published', release });
            } else {
                const release = state.releases.find(item => item.id === command.releaseId);
                if (!release) throw new Error('找不到选中的版本，请刷新后重试');
                if (command.type === 'publish_release') {
                    if (isPublishedRelease(release)) throw new Error('该版本已经是线上版本');
                    await host.publish({ projectId, releaseId: release.id }, request.signal);
                    if (!current()) return false;
                    committed = true;
                    update({ notice: '已切换线上版本' }); await load();
                } else {
                    const expectedRevision = command.expectedRevision ?? getDraftRevision?.() ?? loadedRevision;
                    await host.restore({ projectId, releaseId: release.id, expectedRevision }, request.signal);
                    if (!current()) return false;
                    committed = true;
                    update({ notice: '已恢复到选中版本' });
                    await host.reload({ projectId, reason: 'restore-draft', release });
                    if (current()) await load();
                }
            }
            return current();
        } catch (reason) {
            if (current() && !committed && typeof reason === 'object' && reason !== null && 'status' in reason && reason.status === 409) await load();
            if (current()) update({ error: reason instanceof Error ? reason.message : '版本操作失败' });
            // 写入已成功时保留成功回执；后续重载失败不能使界面把同一创建当作未提交而重试。
            return current() && committed;
        }
        finally { if (current()) { write = null; update({ busy: false }); } }
    };
    return { getSnapshot: () => state, subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, load, execute,
        dispose() { active = false; read?.abort(); write?.abort(); listeners.clear(); } };
}
export type W3DReleaseController = ReturnType<typeof createReleaseController>;
