import { useEffect, useRef, useState } from 'react';

interface Favorites { key: string; refs: string[]; error: string }
export function useCameraFavorites(key: string, enabled: boolean) {
    const [state, setState] = useState<Favorites>({ key: '', refs: [], error: '' }), current = useRef(state);
    current.current = state;
    useEffect(() => {
        const next: Favorites = { key, refs: [], error: '' };
        if (enabled) try {
            const text = localStorage.getItem(key);
            if (text) {
                const value = JSON.parse(text) as { version?: unknown; refs?: unknown };
                if (value.version !== 1 || !Array.isArray(value.refs) || !value.refs.every(ref => typeof ref === 'string')) throw Error();
                next.refs = value.refs;
            }
        } catch { next.error = '收藏配置读取失败，原始存储未覆盖'; }
        current.current = next; setState(next);
    }, [key, enabled]);
    const toggle = (ref: string, wanted?: boolean) => {
        const value = current.current;
        if (!enabled || value.key !== key || value.error) throw Error(value.error || '收藏尚未就绪');
        const exists = value.refs.includes(ref), selected = wanted ?? !exists;
        if (exists === selected) return;
        const next = { ...value, refs: selected ? [...value.refs, ref] : value.refs.filter(item => item !== ref) };
        try { localStorage.setItem(key, JSON.stringify({ version: 1, refs: next.refs })); }
        catch { next.refs = value.refs; next.error = '无法保存收藏，请检查浏览器存储权限'; }
        current.current = next; setState(next);
        if (next.error) throw Error(next.error);
    };
    return { refs: state.key === key && enabled ? state.refs : [], error: state.key === key && enabled ? state.error : '', toggle };
}
