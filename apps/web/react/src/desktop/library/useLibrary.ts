import { useEffect, useRef, useState } from 'react';
import { readToken } from '../../api/client';
import { libraryAction, notifyLibraryChanged, readLibrary, type Library } from './api';

export function useLibrary() {
    const [data, setData] = useState<Library>();
    const [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const lifetime = useRef<AbortController | null>(null);
    async function run<T>(work: (signal: AbortSignal) => Promise<T>, done: (result: T) => void) {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted || busy) return;
        setBusy(true); setError(''); setNotice('');
        try {
            const result = await work(signal);
            if (!signal.aborted) done(result);
        } catch (reason) { if (!signal.aborted) setError(reason instanceof Error ? reason.message : '操作未完成'); }
        finally { if (!signal.aborted) setBusy(false); }
    }
    const refresh = () => run(readLibrary, setData);
    useEffect(() => {
        const controller = new AbortController(), actor = readToken();
        lifetime.current = controller;
        const check = () => { if (readToken() !== actor) { controller.abort(); setData(undefined); } };
        window.addEventListener('storage', check);
        void refresh();
        return () => { controller.abort(); window.removeEventListener('storage', check); };
    }, []);
    function change(input: object, done?: (next: Library) => void) {
        return run(signal => libraryAction({ ...input, revision: data?.revision }, signal), result => {
            setData(result); notifyLibraryChanged(); done?.(result); setNotice('已保存');
        });
    }
    return { data, busy, error, notice, setNotice, setError, refresh, run, change };
}
