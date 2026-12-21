import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

const PageManagerContext = createContext<{
    query: string; setQuery: (query: string) => void;
    openedPages: string[]; openPage: (pageUid: string) => void; closePage: (pageUid: string) => void;
    createRequested: boolean; requestCreate: () => void; clearCreate: () => void;
    autoSaveEnabled: boolean; setAutoSaveEnabled: (enabled: boolean) => void;
    lastSavedAt: string | null; setLastSavedAt: (value: string) => void;
} | null>(null);

export function PageManagerScope({ children }: { children: ReactNode }) {
    const [query, setQuery] = useState('');
    const [openedPages, setOpenedPages] = useState<string[]>([]), [createRequested, setCreateRequested] = useState(false);
    const [autoSaveEnabled, setAutoSaveEnabled] = useState(false), [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
    const openPage = useCallback((pageUid: string) => setOpenedPages(pages => pages.includes(pageUid) ? pages : [...pages, pageUid]), []);
    const closePage = useCallback((pageUid: string) => setOpenedPages(pages => pages.filter(id => id !== pageUid)), []);
    const requestCreate = useCallback(() => setCreateRequested(true), []), clearCreate = useCallback(() => setCreateRequested(false), []);
    return <PageManagerContext value={{ query, setQuery, openedPages, openPage, closePage, createRequested, requestCreate, clearCreate, autoSaveEnabled, setAutoSaveEnabled, lastSavedAt, setLastSavedAt }}>{children}</PageManagerContext>;
}

export function usePageManagerUi() {
    const scope = useContext(PageManagerContext);
    if (!scope) throw Error('页面管理需要编辑器上下文');
    return scope;
}
