import { useEffect, useState, type RefObject } from 'react';

export function useDepthVisibility(host: RefObject<HTMLElement | null>) {
    const [visible, setVisible] = useState(!document.hidden), [reducedMotion, setReducedMotion] = useState(false);
    useEffect(() => {
        const element = host.current; if (!element) return;
        let intersects = true;
        const update = () => setVisible(intersects && !document.hidden), observer = new IntersectionObserver(entries => { intersects = entries.some(entry => entry.isIntersecting); update(); });
        const media = window.matchMedia('(prefers-reduced-motion: reduce)'), motion = () => setReducedMotion(media.matches);
        observer.observe(element); document.addEventListener('visibilitychange', update); media.addEventListener('change', motion); motion(); update();
        return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); media.removeEventListener('change', motion); };
    }, [host]);
    return { visible, reducedMotion };
}
