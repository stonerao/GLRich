import { useEffect, useRef, useState } from 'react';
export { useResource } from '@w3d/agent-react/composer/useResource';

export function useAction() {
    const active = useRef(false), pending = useRef(false);
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const run = async <T,>(action: () => Promise<T>, complete?: (value: T) => void) => {
        if (pending.current) return;
        pending.current = true; setBusy(true); setError('');
        try { const value = await action(); if (active.current) complete?.(value); }
        catch (reason) { if (active.current) setError(reason instanceof Error ? reason.message : '操作失败'); }
        finally { pending.current = false; if (active.current) setBusy(false); }
    };
    return { busy, error, setError, run };
}
