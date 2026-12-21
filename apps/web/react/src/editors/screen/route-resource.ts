import { createScreenSession, PageLockConflictError, type ScreenSession } from '@w3d/screen-core';
import { ApiError, readToken } from '../../api/client';
import { fetchEditorProject, fetchPage, fetchPageLock, fetchProjectDirectory, persistPageWithLock, updatePageLock, type PageLockStatus, type Project, type ProjectPage } from '../../api/projects';
import { fetchScreenRelease } from '../../api/w3d-releases';
import { reconcileKLineSources } from './data/kline-source-coherence';
import { releasedScreen } from './released-route';
import { assertPreviewRevision } from '../preview-revision';

interface LoadedScreen { project: Project; page: ProjectPage; session: ScreenSession; readOnly: boolean; releaseId?: string; lockSessionId?: string }
interface RouteSnapshot { loaded: LoadedScreen | null; error: string; locked: (PageLockStatus & { pageUid: string }) | null; emptyProject?: Project }
const lockRenewalInterval = 60_000;

export function createScreenRouteResource(projectId: string, pageUid: string, readOnly: boolean, lifecycle?: { activate: () => void; dispose: () => void }, token = readToken(), releaseId = '', expectedRevision?: string, initialProject?: Promise<Project>) {
    const controller = new AbortController(), listeners = new Set<() => void>(), lockSessionId = crypto.randomUUID();
    let snapshot: RouteSnapshot = { loaded: null, error: '', locked: null }, started = false, disposed = false, leaving = false, running = false, owners = 0, releaseVersion = 0, lockedPage = '';
    let suspendedPage = '', releaseRequest: Promise<unknown> | null = null, resumeLock: Promise<unknown> | null = null;
    let renewal: Promise<void> | undefined, renewalTimer: number | undefined;
    const publish = (next: RouteSnapshot) => { snapshot = next; listeners.forEach(listener => listener()); };
    const releaseLock = (keepalive = false) => {
        const uid = lockedPage;
        if (!uid) return;
        lockedPage = '';
        if (keepalive) {
            releaseRequest = fetch('/api/project/page/updateLockStatus', { method: 'POST', keepalive: true,
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ projectId, pageUid: uid, lockStatus: 0, lockSessionId }) }).catch(() => undefined);
        } else void updatePageLock(projectId, uid, lockSessionId, token, 0).catch(() => undefined);
    };
    const pageHide = (event: PageTransitionEvent) => {
        leaving = true;
        if (event.persisted) suspendedPage = lockedPage || suspendedPage;
        releaseLock(true);
    };
    const renewLock = () => {
        const uid = lockedPage;
        if (!uid || renewal) return;
        renewal = updatePageLock(projectId, uid, lockSessionId, token, 1, false, true).then(() => undefined).catch(reason => {
            if (lockedPage === uid && reason instanceof ApiError && reason.code === 'PAGE_LOCK_CONFLICT') lockedPage = '';
        }).finally(() => { renewal = undefined; });
    };
    const pageShow = (event: PageTransitionEvent) => {
        if (!event.persisted || disposed) return;
        leaving = false;
        const uid = suspendedPage;
        if (!uid) return;
        const reenter = async () => {
            await releaseRequest;
            await renewal;
            if (disposed || leaving) return;
            assertIdentity();
            const project = await fetchEditorProject(projectId, controller.signal);
            if (disposed || leaving) return;
            assertIdentity();
            if (project.currentUserPermission === 'VIEW' || project.currentUserPermission === 'ADMIN') {
                suspendedPage = '';
                snapshot.loaded?.session.dispose();
                run();
                return;
            }
            await updatePageLock(projectId, uid, lockSessionId, token, 1);
            lockedPage = uid;
            if (disposed || leaving) releaseLock(leaving);
            else suspendedPage = '';
        };
        resumeLock = reenter();
        void resumeLock.catch(() => {
            if (disposed || leaving) return;
            suspendedPage = '';
            snapshot.loaded?.session.dispose();
            run();
        });
    };
    const assertIdentity = () => { if (readToken() !== token) throw Error('登录身份已变化，请重新打开页面。'); };
    const load = async (force = false) => {
        assertIdentity();
        const pending = initialProject;
        initialProject = undefined;
        if (readOnly && releaseId) {
            const [project, release] = await Promise.all([
                pending ?? fetchProjectDirectory(projectId, controller.signal),
                fetchScreenRelease(projectId, releaseId, controller.signal)
            ]);
            controller.signal.throwIfAborted();
            assertIdentity();
            const saved = releasedScreen(project, pageUid, release);
            const session = createScreenSession({ projectId, pageUid: saved.page.pageUid, content: saved.document, draftRevision: 0 });
            publish({ loaded: { project: saved.project, page: saved.page, session, readOnly: true, releaseId }, error: '', locked: null });
            return;
        }
        let project = await (pending ?? fetchEditorProject(projectId, controller.signal));
        controller.signal.throwIfAborted();
        assertIdentity();
        if (readOnly && expectedRevision !== undefined) assertPreviewRevision(expectedRevision, project.draftRevision);
        const matches = pageUid ? project.pages?.filter(page => page.pageUid === pageUid || page.id === pageUid) || [] : [];
        if (matches.length > 1) throw new Error('页面标识不唯一，无法安全打开。');
        const requested = matches[0] ||
            (!pageUid ? project.pages?.find(page => Number(page.isHome) === 1) || project.pages?.[0] : undefined);
        const current = readOnly && requested?.parentPageUid
            ? project.pages?.find(page => page.pageUid === requested.parentPageUid)
            : requested;
        const effectiveReadOnly = readOnly || project.currentUserPermission === 'VIEW' || project.currentUserPermission === 'ADMIN';
        if (!current) {
            if (!pageUid && !effectiveReadOnly && project.projectType !== '3d' && project.pages?.length === 0) {
                if (!controller.signal.aborted) publish({ loaded: null, error: '', locked: null, emptyProject: project });
                return;
            }
            throw new Error(pageUid ? '页面不存在或无权访问。' : '项目中还没有页面。');
        }
        let lockedRevision: number | undefined;
        if (!effectiveReadOnly) {
            if (!project.lockSessionSupported) {
                const status = await fetchPageLock(projectId, current.pageUid, controller.signal);
                assertIdentity();
                if (!status.lockSessionSupported) throw Error('后端尚未启用会话级页面锁，请更新后端后再编辑。');
                if (status.lockStatus === 1 && !force) {
                    publish({ loaded: null, error: '', locked: { ...status, pageUid: current.pageUid } });
                    return;
                }
            }
            try {
                const receipt = await updatePageLock(projectId, current.pageUid, lockSessionId, token, 1, force);
                lockedRevision = receipt.draftRevision;
            } catch (reason) {
                if (reason instanceof ApiError && reason.code === 'PAGE_LOCK_CONFLICT') {
                    const latest = await fetchPageLock(projectId, current.pageUid, controller.signal);
                    if (!controller.signal.aborted) publish({ loaded: null, error: '', locked: { ...latest, pageUid: current.pageUid } });
                    return;
                }
                // 请求超时后服务端可能已经加锁，按会话标识安全地尝试释放。
                void updatePageLock(projectId, current.pageUid, lockSessionId, token, 0).catch(() => undefined);
                throw reason;
            }
            lockedPage = current.pageUid;
            if (disposed || leaving) { releaseLock(leaving); return; }
            assertIdentity();
        }
        // 预览直接使用详情快照。编辑须先由加锁事务确认页面正文所属版本。
        const snapshotRevision = effectiveReadOnly ? project.draftRevision : lockedRevision;
        const page = snapshotRevision !== undefined && snapshotRevision === project.draftRevision && typeof current.contentJson === 'string'
            ? { ...current, draftRevision: snapshotRevision }
            : await fetchPage(projectId, current.pageUid, controller.signal);
        assertIdentity();
        if (!page || page.pageUid !== current.pageUid) throw Error('页面已变更或不存在，请重新加载。');
        if (readOnly && expectedRevision !== undefined) assertPreviewRevision(expectedRevision, page.draftRevision);
        const draftRevision = page.draftRevision ?? project.draftRevision;
        if (typeof draftRevision !== 'number') throw new Error('工程详情缺少版本令牌，请重新加载。');
        if (!effectiveReadOnly && draftRevision !== project.draftRevision) {
            project = await fetchEditorProject(projectId, controller.signal);
            assertIdentity();
            if (project.draftRevision !== draftRevision || !project.pages?.some(item => item.pageUid === page.pageUid))
                throw Error('工程在打开期间发生变化，请重新加载。');
            if (project.currentUserPermission !== 'OWNER' && project.currentUserPermission !== 'EDIT')
                throw Error('当前账号的页面编辑权限已变化，请重新加载。');
        }
        if (controller.signal.aborted) return;
        const persist = persistPageWithLock(lockSessionId, token);
        const session = createScreenSession({ projectId, pageUid: page.pageUid, content: page.contentJson || '{}', draftRevision, reconcileChange: reconcileKLineSources,
            canvasDefaults: { width: page.width ?? project.defaultWidth, height: page.height ?? project.defaultHeight, name: project.projectName },
            persist: effectiveReadOnly ? undefined : async request => {
                await resumeLock;
                if (lockedPage !== page.pageUid) throw new PageLockConflictError('页面编辑锁已失效，请重新打开页面。');
                return persist(request);
            } });
        publish({ loaded: { project, page, session, readOnly: effectiveReadOnly, lockSessionId: effectiveReadOnly ? undefined : lockSessionId }, error: '', locked: null });
    };
    const run = (force = false) => {
        if (running || disposed) return;
        running = true;
        publish({ loaded: null, error: '', locked: null });
        void load(force).catch(reason => {
            releaseLock();
            if (!controller.signal.aborted) publish({ loaded: null, error: reason instanceof Error ? reason.message : '页面加载失败', locked: null });
        }).finally(() => { running = false; });
    };
    return {
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        showSyncedPreview(session: ScreenSession, project: Project, page: ProjectPage) {
            const loaded = snapshot.loaded;
            if (!disposed && loaded?.readOnly && !loaded.releaseId && loaded.session === session) {
                publish({ ...snapshot, loaded: { ...loaded, project, page } });
            }
        },
        acquire() {
            if (disposed) throw Error('页面会话已释放');
            owners++; releaseVersion++;
            lifecycle?.activate();
            if (!started) {
                started = true;
                window.addEventListener('pagehide', pageHide);
                window.addEventListener('pageshow', pageShow);
                if (!readOnly) renewalTimer = window.setInterval(renewLock, lockRenewalInterval);
                run();
            }
            let released = false;
            return () => {
                if (released) return; released = true; owners--;
                const version = ++releaseVersion;
                // StrictMode 和热更新会在同一提交中重新取得会话，不能提前销毁草稿。
                queueMicrotask(() => {
                    if (owners || version !== releaseVersion) return;
                    disposed = true; controller.abort(); snapshot.loaded?.session.dispose(); releaseLock();
                    window.clearInterval(renewalTimer);
                    window.removeEventListener('pagehide', pageHide); window.removeEventListener('pageshow', pageShow); listeners.clear(); lifecycle?.dispose();
                });
            };
        },
        forceOpen() { if (snapshot.locked) run(true); }
    };
}

type ScreenRouteResource = ReturnType<typeof createScreenRouteResource>;
const retained: Map<string, ScreenRouteResource> | undefined = import.meta.hot ? import.meta.hot.data.screenRoutes ||= new Map<string, ScreenRouteResource>() : undefined;
const preparing = new WeakMap<Promise<Project>, ReturnType<typeof routeEntry>>();

function routeEntry(projectId: string, pageUid: string, readOnly: boolean, token: string, releaseId: string, expectedRevision?: string, initialProject?: Promise<Project>) {
    let identity = '';
    const resource = createScreenRouteResource(projectId, pageUid, readOnly, retained ? {
        activate: () => { if (identity) retained.set(identity, resource); },
        dispose: () => { if (retained.get(identity) === resource) retained.delete(identity); }
    } : undefined, token, releaseId, expectedRevision, initialProject);
    return { pageUid, resource, bind(key: string) { identity = key; return resource; } };
}

// 路由守卫放行后即可申请锁。借用期只覆盖旧页面到新路由的首次提交，取消或卸载仍按会话释放。
export function prepareScreenPage(projectId: string, pageUid: string, project: Promise<Project>, actor: string, signal: AbortSignal) {
    const entry = routeEntry(projectId, pageUid, false, actor, '', undefined, project);
    const release = entry.resource.acquire();
    preparing.set(project, entry);
    const end = () => {
        signal.removeEventListener('abort', end);
        preparing.delete(project);
        release();
    };
    signal.addEventListener('abort', end, { once: true });
    return end;
}

export function screenRouteResource(identity: string, projectId: string, pageUid: string, readOnly: boolean, token: string, releaseId = '', expectedRevision?: string, initialProject?: Promise<Project>) {
    const prepared = !readOnly && initialProject ? preparing.get(initialProject) : undefined;
    if (prepared?.pageUid === pageUid) return prepared.bind(identity);
    const existing = retained?.get(identity);
    if (existing) return existing;
    return routeEntry(projectId, pageUid, readOnly, token, releaseId, expectedRevision, initialProject).bind(identity);
}
