import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from 'react';

type Pending = { dirty: boolean; busy: boolean };
export type LibraryPendingRegistry = Map<string, { current: Pending }>;
const Context = createContext<LibraryPendingRegistry | null>(null);

export function LibraryPendingProvider({ registry, children }: { registry: LibraryPendingRegistry; children: ReactNode }) {
    return <Context value={registry}>{children}</Context>;
}

export function useLibraryPending(dirty: boolean, busy: boolean) {
    const registry = useContext(Context), id = useId(), current = useRef({ dirty, busy });
    current.current = { dirty, busy };
    useEffect(() => {
        registry?.set(id, current);
        return () => { if (registry?.get(id) === current) registry.delete(id); };
    }, [registry, id]);
}
