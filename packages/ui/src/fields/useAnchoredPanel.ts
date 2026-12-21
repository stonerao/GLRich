import { useLayoutEffect, useState, type RefObject } from 'react';

export function useAnchoredPanel(anchor: RefObject<HTMLElement | null>, content: HTMLElement | null, enabled = true) {
    const [position, setPosition] = useState({ left: 12, top: 12 });
    useLayoutEffect(() => {
        const trigger = anchor.current;
        if (!enabled || !content || !trigger) return;
        const update = () => {
            const rect = trigger.getBoundingClientRect(), width = content.offsetWidth, height = content.offsetHeight;
            const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
            const top = rect.bottom + 8 + height > window.innerHeight - 12 ? Math.max(12, rect.top - height - 8) : rect.bottom + 8;
            setPosition(before => before.left === left && before.top === top ? before : { left, top });
        };
        const observer = new ResizeObserver(update);
        observer.observe(content);
        observer.observe(trigger);
        window.addEventListener('resize', update);
        window.addEventListener('scroll', update, true);
        update();
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', update, true);
        };
    }, [anchor, content, enabled]);
    return position;
}
