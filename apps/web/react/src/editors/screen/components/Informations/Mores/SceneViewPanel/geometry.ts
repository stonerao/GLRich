import type { FeedRect } from './model';

const rect = (left: number, top: number, right: number, bottom: number): FeedRect => ({ left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });

export function cameraPanelGeometry(element: HTMLElement): { full: FeedRect; clip: FeedRect } | null {
    const document = element.ownerDocument, window = document.defaultView;
    if (!window || !element.isConnected || document.visibilityState === 'hidden') return null;
    const full = element.getBoundingClientRect();
    if (full.width <= 0 || full.height <= 0) return null;
    let clip = rect(Math.max(0, full.left), Math.max(0, full.top), Math.min(window.innerWidth, full.right), Math.min(window.innerHeight, full.bottom));
    for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
        const style = window.getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return null;
        if (ancestor === element) continue;
        const bounds = ancestor.getBoundingClientRect(), clipX = /hidden|clip|auto|scroll/.test(style.overflowX || style.overflow), clipY = /hidden|clip|auto|scroll/.test(style.overflowY || style.overflow);
        clip = rect(clipX ? Math.max(clip.left, bounds.left) : clip.left, clipY ? Math.max(clip.top, bounds.top) : clip.top, clipX ? Math.min(clip.right, bounds.right) : clip.right, clipY ? Math.min(clip.bottom, bounds.bottom) : clip.bottom);
    }
    if (!clip.width || !clip.height) return null;
    if (document.elementsFromPoint && ![[0.5, 0.5], [0.1, 0.1], [0.9, 0.9]].some(([x, y]) => {
        for (const hit of document.elementsFromPoint(clip.left + clip.width * x, clip.top + clip.height * y)) {
            if (element === hit || element.contains(hit) || hit.contains(element)) return true;
            const style = window.getComputedStyle(hit);
            if (style.opacity === '0' || style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.backgroundImage === 'none' && !hit.textContent?.trim() && !hit.children.length) continue;
            return false;
        }
        return false;
    })) return null;
    return { full: rect(full.left, full.top, full.right, full.bottom), clip };
}
