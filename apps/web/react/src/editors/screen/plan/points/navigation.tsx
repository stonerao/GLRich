import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useBlocker, useLocation, type Location } from 'react-router-dom';
import { pageReference } from '../../controls/navigation/model';
import { isOverview } from '../../overview/route';
import type { ScreenSession } from '@w3d/screen-core';
import type { W3DSession } from '@w3d/editor-w3d-react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../../../api/client';

interface PointDraft { dirty: boolean; save: () => Promise<boolean>; discard: () => Promise<boolean> }
interface NavigationDraft { kind: 'page' | 'point' | 'scene' | 'staged'; dirty: () => boolean; save: (options?: { keepOpen?: boolean }) => Promise<boolean>; discard: () => Promise<boolean> }
interface NavigationContext {
    drafts: Map<string, { current: NavigationDraft }>;
    blocked: boolean;
    afterNavigation: (path: string, action: () => void) => void;
    requestLogout: (action: () => Promise<void>, onError: (reason: unknown) => void) => void;
    assertClean: () => void;
    assertPointClean: () => void;
    assertSceneClean: () => void;
    saveSceneDrafts: () => Promise<void>;
    markPageDeleted: () => void;
}
const Context = createContext<NavigationContext | null>(null);
export function usePointDraftRegistration(id: string, draft: PointDraft) {
    const registry = useContext(Context)?.drafts;
    const current = useRef<NavigationDraft>({ kind: 'point', dirty: () => draft.dirty, save: draft.save, discard: draft.discard });
    current.current = { kind: 'point', dirty: () => draft.dirty, save: draft.save, discard: draft.discard };
    useEffect(() => { const key = 'point:' + id; registry?.set(key, current); return () => { if (registry?.get(key) === current) registry.delete(key); }; }, [registry, id]);
}

export function useStagedDraftRegistration(changed: boolean | (() => boolean), close: () => void, busy = false) {
    const registry = useContext(Context)?.drafts, id = useId(), inputs = useRef(new Map<HTMLInputElement | HTMLTextAreaElement, string | boolean>());
    const current = useRef<NavigationDraft>(null!);
    current.current = { kind: 'staged', dirty: () => busy || (typeof changed === 'function' ? changed() : changed) || [...inputs.current].some(([input, initial]) => input.isConnected && (typeof initial === 'boolean' ? (input as HTMLInputElement).checked !== initial : input.value !== initial)), save: async () => false, discard: async () => { if (busy) throw Error('操作正在进行，请等待完成后再离开'); close(); return true; } };
    useEffect(() => {
        if (!registry) return;
        const key = 'staged:' + id;
        registry.set(key, current);
        const beforeUnload = (event: BeforeUnloadEvent) => { if (current.current.dirty()) { event.preventDefault(); event.returnValue = ''; } };
        window.addEventListener('beforeunload', beforeUnload);
        return () => { if (registry.get(key) === current) registry.delete(key); window.removeEventListener('beforeunload', beforeUnload); };
    }, [registry, id]);
    return (event: FormEvent<HTMLElement>) => {
        const input = event.target;
        if (!event.currentTarget.contains(input as Node) || !(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) || input.closest('[data-staged-draft-ignore]') || inputs.current.has(input)) return;
        inputs.current.set(input, input instanceof HTMLInputElement && ['checkbox', 'radio'].includes(input.type) ? input.defaultChecked : input.defaultValue);
    };
}

export function useSceneDraftRegistration(id: string, session: W3DSession, save: () => Promise<void>, close: () => void) {
    const registry = useContext(Context)?.drafts;
    const busy = () => { const snapshot = session.getSnapshot(); return snapshot.saving || snapshot.applying || snapshot.agentExecuting; };
    const current = useRef<NavigationDraft>(null!);
    current.current = {
        kind: 'scene',
        dirty: () => session.getSnapshot().dirty || busy(),
        save: async ({ keepOpen } = {}) => {
            if (busy()) throw Error('三维场景正在保存或执行操作，请稍后再离开');
            await save();
            if (session.getSnapshot().dirty || busy()) return false;
            if (!keepOpen) close();
            return true;
        },
        discard: async () => {
            if (busy()) throw Error('三维场景正在保存或执行操作，请稍后再离开');
            close(); return true;
        }
    };
    useEffect(() => {
        const key = 'scene:' + id;
        registry?.set(key, current);
        const beforeUnload = (event: BeforeUnloadEvent) => { if (current.current.dirty()) { event.preventDefault(); event.returnValue = ''; } };
        window.addEventListener('beforeunload', beforeUnload);
        return () => { if (registry?.get(key) === current) registry.delete(key); window.removeEventListener('beforeunload', beforeUnload); };
    }, [registry, id, session]);
}

export function usePageDraftRegistration(session: ScreenSession, pageBusy: () => boolean) {
    const registry = useContext(Context)?.drafts;
    const current = useRef<NavigationDraft>({ kind: 'page', dirty: () => session.getSnapshot().dirty, save: async () => false, discard: async () => true });
    current.current = {
        kind: 'page',
        dirty: () => {
            const snapshot = session.getSnapshot();
            return pageBusy() || snapshot.dirty || snapshot.saveState === 'saving' || snapshot.committing || snapshot.agentExecuting;
        },
        save: async () => {
            if (pageBusy()) throw Error('页面操作处理中，请稍后再切换');
            await session.save();
            const snapshot = session.getSnapshot();
            return !snapshot.dirty && !snapshot.committing && !snapshot.agentExecuting;
        },
        discard: async () => {
            const snapshot = session.getSnapshot();
            if (pageBusy() || snapshot.saveState === 'saving' || snapshot.committing || snapshot.agentExecuting) throw Error('页面正在保存或执行操作，请稍后再切换');
            session.discardChanges();
            return true;
        }
    };
    useEffect(() => {
        if (!registry) return;
        registry.set('page', current);
        const beforeUnload = (event: BeforeUnloadEvent) => { if (current.current.dirty()) { event.preventDefault(); event.returnValue = ''; } };
        window.addEventListener('beforeunload', beforeUnload);
        return () => {
            if (registry.get('page') === current) registry.delete('page');
            window.removeEventListener('beforeunload', beforeUnload);
        };
    }, [registry, session]);
}

export const useScreenNavigationGuard = () => useContext(Context);

export function useEditorLogout(actor: string, reportError: (message: string) => void) {
    const guard = useScreenNavigationGuard();
    return (logout: () => Promise<void>) => {
        const action = async () => {
            if (readToken() !== actor) throw Error('登录身份已变化，请切回原账号后再退出当前编辑器');
            await logout();
        };
        const onError = (reason: unknown) => reportError(reason instanceof Error ? reason.message : '退出登录失败');
        if (guard) guard.requestLogout(action, onError); else void action().catch(onError);
    };
}

function changesPage(current: Location, next: Location) {
    const from = new URLSearchParams(current.search), to = new URLSearchParams(next.search);
    if (isOverview(from) !== isOverview(to) || pageReference(from) !== pageReference(to)) return true;
    if (current.pathname === next.pathname) return false;
    const editProject = (path: string) => /^\/glrich\/chart\/(?:home|edit)\/([^/]+)(?:\/|$)/u.exec(path)?.[1];
    const project = editProject(current.pathname);
    return !project || project !== editProject(next.pathname);
}
function routeKey(location: Pick<Location, 'pathname' | 'search' | 'hash'>) {
    return location.pathname + location.search + location.hash;
}

export function PointDraftNavigation({ children }: { children: ReactNode }) {
    const drafts = useMemo(() => new Map<string, { current: NavigationDraft }>(), []), location = useLocation();
    const pending = useRef<{ from: string; target: string; action: () => void } | null>(null);
    const deletedPage = useRef(false);
    const affected = (current: Location, next: Location) => [...drafts.values()].filter(value => value.current.dirty() && (value.current.kind !== 'page' || !deletedPage.current && changesPage(current, next)));
    const blocker = useBlocker(({ currentLocation, nextLocation }) => affected(currentLocation, nextLocation).length > 0);
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [logout, setLogout] = useState<(() => Promise<void>) | null>(null);
    useEffect(() => {
        deletedPage.current = false;
        const action = pending.current;
        if (!action || action.from === location.key) return;
        pending.current = null;
        if (action.target === routeKey(location)) action.action();
    }, [location.key, location.pathname, location.search, location.hash]);
    const afterNavigation = (path: string, action: () => void) => {
        const target = new URL(path, 'http://navigation.invalid');
        pending.current = { from: location.key, target: target.pathname + target.search + target.hash, action };
    };
    const assertClean = () => {
        if ([...drafts.values()].some(value => value.current.dirty())) throw Error('当前页面、组件设置、点位或三维场景有未处理的修改，请先确认、保存或放弃后再切换');
    };
    const assertPointClean = () => {
        if ([...drafts.values()].some(value => value.current.kind === 'point' && value.current.dirty())) throw Error('当前点位有未保存的修改，请先保存或放弃后再删除页面');
        if ([...drafts.values()].some(value => value.current.kind === 'scene' && value.current.dirty())) throw Error('当前三维场景有未保存的修改，请先保存或放弃后再删除页面');
        if ([...drafts.values()].some(value => value.current.kind === 'staged' && value.current.dirty())) throw Error('组件设置尚未确认，请先确认或取消后再删除页面');
    };
    const assertSceneClean = () => {
        if ([...drafts.values()].some(value => value.current.kind === 'scene' && value.current.dirty())) throw Error('当前三维场景有未保存的修改，请先保存或放弃');
    };
    const saveSceneDrafts = useCallback(async () => {
        for (const { current } of [...drafts.values()]) {
            if (current.kind === 'scene' && current.dirty() && !await current.save({ keepOpen: true }))
                throw Error('三维场景仍有未保存的修改，请继续编辑');
        }
        if ([...drafts.values()].some(({ current }) => current.kind === 'scene' && current.dirty()))
            throw Error('保存期间三维场景发生变化，请再次保存');
    }, [drafts]);
    const requestLogout = (action: () => Promise<void>, onError: (reason: unknown) => void) => {
        if (busy || logout || blocker.state === 'blocked') return;
        if ([...drafts.values()].some(value => value.current.dirty())) { setError(''); setLogout(() => action); }
        else void action().catch(onError);
    };
    const reset = () => { pending.current = null; setLogout(null); setError(''); if (blocker.state === 'blocked') blocker.reset(); };
    const leave = async (action: 'save' | 'discard') => {
        if (busy || !logout && blocker.state !== 'blocked') return;
        setBusy(true); setError('');
        try {
            const priority = { staged: 0, point: 1, scene: 2, page: 3 };
            const owned = [...drafts.values()].sort((a, b) => priority[a.current.kind] - priority[b.current.kind]);
            for (const value of owned) {
                const draft = value.current;
                if (draft.dirty() && (logout || draft.kind !== 'page' || blocker.state === 'blocked' && !deletedPage.current && changesPage(location, blocker.location)) && !await draft[action]())
                    throw Error(draft.kind === 'staged' ? '请先在组件设置中确认或取消修改' : draft.kind === 'point' ? '点位修改未处理成功，请继续编辑并查看工作区提示' : draft.kind === 'scene' ? '三维场景仍有未保存的修改，请继续编辑' : '页面仍有未保存的修改，请继续编辑');
            }
            if (logout) await logout();
            else if (blocker.state === 'blocked') blocker.proceed();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '无法离开当前页面'); }
        finally { setBusy(false); }
    };
    const blocked = blocker.state === 'blocked' || Boolean(logout), entries = logout ? [...drafts.values()].filter(value => value.current.dirty()) : blocker.state === 'blocked' ? affected(location, blocker.location) : [];
    const pageDirty = entries.some(value => value.current.kind === 'page'), pointDirty = entries.some(value => value.current.kind === 'point'), sceneDirty = entries.some(value => value.current.kind === 'scene'), stagedDirty = entries.some(value => value.current.kind === 'staged');
    const readyToLogout = Boolean(logout) && !pageDirty && !pointDirty && !sceneDirty && !stagedDirty;
    const subjects = [pageDirty && '页面', pointDirty && '点位', sceneDirty && '三维场景'].filter(Boolean).join('、');
    const title = readyToLogout ? '退出登录' : stagedDirty ? '组件设置尚未确认' : sceneDirty ? `保存${subjects}修改？` : pageDirty && pointDirty ? '保存页面与点位修改？' : pageDirty ? '保存当前页面的更改？' : '有未保存的点位修改';
    const description = readyToLogout ? '草稿已处理，请检查提示后重试退出。' : stagedDirty ? '请返回设置窗口确认或取消修改；放弃离开会同时丢弃其他未保存的修改。' : logout ? `退出登录前，请保存或放弃${subjects}的未保存修改。` : sceneDirty ? `离开前，请保存或放弃${subjects}的未保存修改。` : pageDirty && pointDirty ? '先保存或放弃页面和点位草稿，再离开当前页面。' : pageDirty ? '切换页面前，选择保存或放弃当前更改。' : '先保存源三维点位并同步页面，或明确放弃当前点位草稿。';
    return <Context value={{ drafts, blocked, afterNavigation, requestLogout, assertClean, assertPointClean, assertSceneClean, saveSceneDrafts, markPageDeleted: () => { deletedPage.current = true; } }}>{children}<Dialog open={blocked} onOpenChange={open => { if (!open && !busy) reset(); }}><DialogContent title={title} description={description} style={{ zIndex: 'calc(var(--mogl-z-modal) + 101)' }} overlayStyle={{ zIndex: 'calc(var(--mogl-z-modal) + 100)' }}>
        {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button disabled={busy} onClick={reset}>{stagedDirty ? '返回设置' : logout ? '继续编辑' : pageDirty && !pointDirty && !sceneDirty ? '取消' : '继续编辑'}</Button>{!readyToLogout && <Button disabled={busy} onClick={() => { void leave('discard'); }}>{logout ? '放弃并退出' : pageDirty && !pointDirty && !sceneDirty && !stagedDirty ? '放弃更改' : '放弃并离开'}</Button>}{!stagedDirty && <Button variant="primary" disabled={busy} onClick={() => { void leave('save'); }}>{readyToLogout ? '重试退出' : logout ? '保存并退出' : pageDirty && !pointDirty && !sceneDirty ? '保存并切换' : '保存并离开'}</Button>}</div>
    </DialogContent></Dialog></Context>;
}
