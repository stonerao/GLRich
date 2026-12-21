import { useEffect, useRef, useState } from 'react';

export function useResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>, enabled = true, owner?: object) {
    const loader = useRef(load); loader.current = load;
    const [revision, reload] = useState(0), [state, setState] = useState<{ key: string; owner?: object; data: T | null; loading: boolean; error: string }>({ key: '', owner, data: null, loading: enabled, error: '' });
    useEffect(() => {
        const controller = new AbortController();
        setState({ key, owner, data: null, loading: enabled, error: '' });
        if (enabled) void loader.current(controller.signal).then(data => {
            if (!controller.signal.aborted) setState({ key, owner, data, loading: false, error: '' });
        }).catch(reason => { if (!controller.signal.aborted) setState({ key, owner, data: null, loading: false, error: reason instanceof Error ? reason.message : '读取失败' }); });
        return () => controller.abort();
    }, [key, revision, enabled, owner]);
    return { ...(state.key === key && state.owner === owner ? state : { data: null, loading: enabled, error: '' }), reload: () => reload(value => value + 1) };
}
