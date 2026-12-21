import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

interface Offset { pinned: boolean; top: number; height: number; first?: string; revision?: string; unread?: boolean }

export function useThreadScroll(surface: RefObject<HTMLDivElement | null>, target: HTMLElement | null | undefined,
    visible: boolean, key: string, revision: string, first?: string) {
    const [away, setAway] = useState(false);
    const [unread, setUnread] = useState(false);
    const offsets = useRef(new Map<string, Offset>());
    const latest = useCallback(() => {
        const body = surface.current?.querySelector<HTMLElement>('.react-agent-body');
        if (body) body.scrollTop = body.scrollHeight;
    }, [surface]);
    useLayoutEffect(() => {
        const body = surface.current?.querySelector<HTMLElement>('.react-agent-body');
        if (!visible || !body) return;
        const saved: Offset = offsets.current.get(key) || { pinned: true, top: 0, height: 0 };
        offsets.current.set(key, saved);
        body.scrollTop = saved.pinned ? body.scrollHeight : saved.top;
        setAway(!saved.pinned);
        const track = () => {
            if (!body.clientHeight) return;
            saved.pinned = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
            saved.top = body.scrollTop;
            if (saved.pinned) {
                saved.unread = false;
                setUnread(false);
            }
            setAway(!saved.pinned);
        };
        const observer = new ResizeObserver(() => {
            if (saved.pinned) body.scrollTop = body.scrollHeight;
        });
        observer.observe(body);
        if (body.firstElementChild) observer.observe(body.firstElementChild);
        body.addEventListener('scroll', track, { passive: true });
        return () => { observer.disconnect(); body.removeEventListener('scroll', track); };
    }, [key, surface, target, visible]);

    useLayoutEffect(() => {
        const body = surface.current?.querySelector<HTMLElement>('.react-agent-body');
        const saved = offsets.current.get(key);
        if (!visible || !body || !saved) return;
        if (saved.pinned) body.scrollTop = body.scrollHeight;
        // 加载更早的消息后保持阅读位置，防止浏览器滚动锚点和手动补偿叠加。
        else if (first && saved.first && first !== saved.first && body.scrollHeight > saved.height) {
            body.scrollTop = saved.top + body.scrollHeight - saved.height;
        }
        saved.unread = !saved.pinned && (saved.unread || saved.revision !== revision);
        saved.revision = revision;
        setUnread(saved.unread);
        saved.height = body.scrollHeight;
        saved.first = first;
    }, [surface, visible, key, revision, first, target]);
    return { away, unread, latest };
}
