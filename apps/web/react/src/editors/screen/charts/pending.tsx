import { createContext, useContext, useEffect, useRef } from 'react';

export type DataDraftReporter = (id: symbol, pending: boolean) => void;
export const DataDraftContext = createContext<DataDraftReporter | null>(null);

export function useDataDraftPending(pending: boolean) {
    const report = useContext(DataDraftContext), id = useRef(Symbol('data-draft'));
    useEffect(() => {
        if (!report || !pending) return;
        const key = id.current;
        report(key, true);
        return () => report(key, false);
    }, [report, pending]);
}
