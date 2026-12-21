import { useEffect, useLayoutEffect, useRef } from 'react';
import { ApiError, readToken, requestData } from '../../../api/client';

export interface ProjectHead {
    projectId: string;
    draftRevision: number;
    currentPublishedReleaseId: string | null;
}

interface ChangeFeed {
    state: ProjectHead;
    cursor: string | null;
    hasMore: boolean;
}

function readCursor(key: string) {
    try { return sessionStorage.getItem(key) || undefined; } catch { return undefined; }
}

function saveCursor(key: string, cursor: string | null) {
    try { if (cursor) sessionStorage.setItem(key, cursor); else sessionStorage.removeItem(key); } catch { /* 游标仍保存在当前会话内存中。 */ }
}

export function useProjectChanges(projectId: string, actor: string, accountId: string, update: (head: ProjectHead, signal: AbortSignal) => Promise<void>) {
    const latest = useRef(update);
    useLayoutEffect(() => { latest.current = update; });
    useEffect(() => {
        if (!projectId || !actor || !accountId || readToken() !== actor) return;
        const controller = new AbortController();
        const cursorKey = 'glrich:cli-changes:' + accountId + ':' + projectId;
        let cursor = readCursor(cursorKey), timer: number | undefined, running = false, stopped = false;
        const path = '/project/' + encodeURIComponent(projectId) + '/cli-changes';

        const tick = async () => {
            if (stopped || running || controller.signal.aborted || readToken() !== actor) return;
            running = true;
            clearTimeout(timer);
            let next = 4000;
            try {
                const feed = await requestData<ChangeFeed>(path, { params: { cursor }, signal: controller.signal, timeout: 8000 });
                if (controller.signal.aborted || readToken() !== actor || feed.state.projectId !== projectId) return;
                await latest.current(feed.state, controller.signal);
                if (controller.signal.aborted || readToken() !== actor) return;
                cursor = feed.cursor ?? undefined;
                saveCursor(cursorKey, feed.cursor);
                if (feed.hasMore) next = 0;
            } catch (reason) {
                if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) stopped = true;
                next = 8000;
            } finally {
                running = false;
                if (!stopped && !controller.signal.aborted && readToken() === actor) timer = window.setTimeout(() => void tick(), next);
            }
        };

        const resume = () => { void tick(); };
        window.addEventListener('online', resume);
        window.addEventListener('focus', resume);
        void tick();
        return () => {
            controller.abort();
            clearTimeout(timer);
            window.removeEventListener('online', resume);
            window.removeEventListener('focus', resume);
        };
    }, [projectId, actor, accountId]);
}
