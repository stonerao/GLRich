import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { findComponentById, type ScreenSession } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { useStagedDraftRegistration } from '../../../../plan/points/navigation';

interface HistoryDraft { text: string; base: string; error: string }
interface HistoryDrafts {
    entries: ReadonlyMap<string, HistoryDraft>;
    get: (id: string) => HistoryDraft | undefined;
    setText: (id: string, text: string, base: string) => void;
    setError: (id: string, error: string) => void;
    discard: (id: string) => void;
    discardAll: () => void;
    hasPending: () => boolean;
    prepareSave: () => void;
}

const Context = createContext<HistoryDrafts | null>(null);

export function SceneTimeDraftProvider({ children, session }: { children: ReactNode; session?: ScreenSession }) {
    const current = useMemo(() => ({ current: new Map<string, HistoryDraft>() }), [session]);
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);
    const publish = useCallback((next: Map<string, HistoryDraft>) => { current.current = next; refresh(); }, [current]);
    const discard = useCallback((id: string) => { if (current.current.has(id)) { const next = new Map(current.current); next.delete(id); publish(next); } }, [publish]);
    const setText = useCallback((id: string, text: string, base: string) => {
        if (text === base) { discard(id); return; }
        const next = new Map(current.current), previous = next.get(id);
        next.set(id, { text, base: previous?.base ?? base, error: '' }); publish(next);
    }, [discard, publish]);
    const setError = useCallback((id: string, error: string) => {
        const previous = current.current.get(id); if (!previous) return;
        const next = new Map(current.current); next.set(id, { ...previous, error }); publish(next);
    }, [publish]);
    const discardAll = useCallback(() => publish(new Map()), [publish]);
    const hasPending = useCallback(() => current.current.size > 0, [current]);
    const prepareSave = useCallback(() => {
        const active = document.activeElement;
        if (active instanceof HTMLTextAreaElement && current.current.has(active.dataset.sceneTimeDraft || '')) flushSync(() => active.blur());
        if (current.current.size) throw Error('请先处理尚未应用的场景时间历史快照输入');
    }, [current]);
    useStagedDraftRegistration(hasPending, discardAll);
    return <Context value={{ entries: current.current, get: id => current.current.get(id), setText, setError, discard, discardAll, hasPending, prepareSave }}>{children}</Context>;
}

export function useSceneTimeDrafts() {
    const context = useContext(Context);
    if (!context) throw Error('场景时间输入需要属性面板草稿作用域');
    return context;
}

export function SceneTimeDraftNotice({ session, activeId, run, prepareInput }: { session: ScreenSession; activeId?: string; run: (action: () => unknown) => void; prepareInput?: () => void }) {
    const drafts = useSceneTimeDrafts(), document = session.getSnapshot().document;
    const pending = [...drafts.entries].filter(([id]) => id !== activeId);
    if (!pending.length) return null;
    return <div className="inspector-section" role="status">{pending.map(([id]) => {
        const component = findComponentById(document, id);
        return <div key={id}><p>“{component?.chartConfig?.title || '场景时间组件'}”有未应用的历史快照输入，保存页面不会包含这份输入。</p>
            {component && <Button size="sm" onClick={() => run(() => { prepareInput?.(); session.select([id]); })}>返回编辑</Button>}{' '}
            <Button size="sm" onClick={() => drafts.discard(id)}>放弃输入</Button></div>;
    })}</div>;
}
