import './styles/scrollbars.css';

const managed = 'data-w3d-overlay-scrollbars';
const thickness = 10;
type Axis = 'x' | 'y';
type ScrollTarget = { element: HTMLElement; x: boolean; y: boolean; rtl: boolean };

function allowsScroll(overflow: string) {
    return overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay';
}

function scrollAxes(element: HTMLElement) {
    const style = getComputedStyle(element);
    if (element instanceof HTMLSelectElement || style.getPropertyValue('--w3d-scrollbar-visibility').trim() === 'hidden') return null;

    const page = element === document.scrollingElement;
    const overflow = page && style.overflow === 'visible' ? getComputedStyle(document.body) : style;
    const x = allowsScroll(overflow.overflowX) || page && overflow.overflowX === 'visible';
    const y = allowsScroll(overflow.overflowY) || page && overflow.overflowY === 'visible';
    return x || y ? { x, y, rtl: style.direction === 'rtl' } : null;
}

function viewportBox(element: HTMLElement) {
    if (element === document.scrollingElement) {
        return { left: 0, top: 0, right: element.clientWidth, bottom: element.clientHeight };
    }
    const rect = element.getBoundingClientRect();
    const scaleX = rect.width / (element.offsetWidth || 1);
    const scaleY = rect.height / (element.offsetHeight || 1);
    const left = rect.left + element.clientLeft * scaleX;
    const top = rect.top + element.clientTop * scaleY;
    return { left, top, right: left + element.clientWidth * scaleX, bottom: top + element.clientHeight * scaleY };
}

function clipBox(element: HTMLElement) {
    const root = document.documentElement;
    const clip = { left: 0, top: 0, right: root.clientWidth, bottom: root.clientHeight };
    for (let parent = element.parentElement; parent && parent !== document.body && parent !== root; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.display === 'contents' || style.overflow === 'visible') continue;
        const box = viewportBox(parent);
        if (style.overflowX !== 'visible') {
            clip.left = Math.max(clip.left, box.left);
            clip.right = Math.min(clip.right, box.right);
        }
        if (style.overflowY !== 'visible') {
            clip.top = Math.max(clip.top, box.top);
            clip.bottom = Math.min(clip.bottom, box.bottom);
        }
    }
    return clip;
}

function scrollRange(element: HTMLElement, axis: Axis) {
    return axis === 'x' ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
}

function makeRail(axis: Axis, overlay: HTMLElement, onDragEnd: () => void) {
    const rail = document.createElement('div');
    const thumb = document.createElement('div');
    rail.className = `w3d-scrollbar w3d-scrollbar--${axis}`;
    rail.append(thumb);
    overlay.append(rail);

    const horizontal = axis === 'x';
    let travel = 0;
    let target: HTMLElement;
    let drag: { pointer: number; origin: number; offset: number } | undefined;
    const coordinate = (event: PointerEvent) => horizontal ? event.clientX : event.clientY;
    const offset = () => horizontal ? target.scrollLeft : target.scrollTop;

    thumb.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !travel) return;
        event.preventDefault();
        drag = { pointer: event.pointerId, origin: coordinate(event), offset: offset() };
        thumb.setPointerCapture(event.pointerId);
        thumb.dataset.dragging = '';
    });
    thumb.addEventListener('pointermove', event => {
        if (drag?.pointer !== event.pointerId) return;
        const value = drag.offset + (coordinate(event) - drag.origin) * scrollRange(target, axis) / travel;
        target.scrollTo(horizontal ? { left: value, behavior: 'instant' } : { top: value, behavior: 'instant' });
    });
    thumb.addEventListener('lostpointercapture', () => {
        drag = undefined;
        delete thumb.dataset.dragging;
        onDragEnd();
    });

    return {
        get dragging() { return Boolean(drag); },
        hide() { rail.hidden = true; },
        draw(element: HTMLElement, length: number, left: number, top: number, rtl = false) {
            target = element;
            const range = scrollRange(element, axis);
            const viewport = horizontal ? element.clientWidth : element.clientHeight;
            const size = Math.min(length, Math.max(20, length * viewport / (viewport + range)));
            travel = length - size;
            const progress = (offset() + (rtl ? range : 0)) / range;
            rail.hidden = false;
            rail.style.left = `${left}px`;
            rail.style.top = `${top}px`;
            rail.style[horizontal ? 'width' : 'height'] = `${length}px`;
            thumb.style[horizontal ? 'width' : 'height'] = `${size}px`;
            thumb.style.transform = `translate${horizontal ? 'X' : 'Y'}(${Math.max(0, Math.min(1, progress)) * travel}px)`;
        }
    };
}

export function installOverlayScrollbars() {
    const root = document.documentElement;
    if (root.hasAttribute(managed) || !('showPopover' in HTMLElement.prototype) || !CSS.supports('scrollbar-width', 'none')) return;

    const overlay = document.createElement('div');
    overlay.className = 'w3d-scrollbar-overlay';
    overlay.popover = 'manual';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.dataset.runtimeControl = '';

    let source: Element | null = null;
    let active: ScrollTarget | undefined;
    let observed: HTMLElement[] = [];
    let frame = 0;
    const horizontal = makeRail('x', overlay, schedule);
    const vertical = makeRail('y', overlay, schedule);
    const resize = new ResizeObserver(schedule);
    const mutations = new MutationObserver(schedule);

    function schedule() {
        if (!frame) frame = requestAnimationFrame(render);
    }

    function render() {
        frame = 0;
        const candidates: HTMLElement[] = [];
        active = undefined;
        for (let element = source?.isConnected ? source : null; element; element = element.parentElement) {
            if (!(element instanceof HTMLElement)) continue;
            const axes = scrollAxes(element);
            if (!axes) continue;
            candidates.push(element);
            const x = axes.x && scrollRange(element, 'x') > 0;
            const y = axes.y && scrollRange(element, 'y') > 0;
            if (x || y) {
                active = { element, x, y, rtl: axes.rtl };
                break;
            }
        }
        if (observed.length !== candidates.length || observed.some((element, index) => element !== candidates[index])) {
            resize.disconnect();
            mutations.disconnect();
            observed = candidates;
            for (const element of observed) {
                resize.observe(element === document.scrollingElement ? document.body : element);
                if (element !== document.scrollingElement) {
                    mutations.observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
                }
            }
        }
        if (!active) {
            overlay.remove();
            return;
        }

        const { element, x, y, rtl } = active;
        const box = viewportBox(element);
        const clip = clipBox(element);
        const width = box.right - box.left;
        const height = box.bottom - box.top;
        if (x && width > thickness) horizontal.draw(element, width - (y ? thickness : 0), box.left, box.bottom - thickness, rtl);
        else horizontal.hide();
        if (y && height > thickness) vertical.draw(element, height - (x ? thickness : 0), box.right - thickness, box.top);
        else vertical.hide();

        // 顶层浮层不参与容器布局，裁剪到滚动区域，避免遮住相邻面板。
        overlay.style.clipPath = `inset(${Math.max(clip.top, box.top)}px ${Math.max(0, root.clientWidth - Math.min(clip.right, box.right))}px ${Math.max(0, root.clientHeight - Math.min(clip.bottom, box.bottom))}px ${Math.max(clip.left, box.left)}px)`;
        const host = element === document.scrollingElement ? document.body : element instanceof HTMLTextAreaElement ? element.parentElement : element;
        if (overlay.parentElement !== host) host?.append(overlay);
        if (!overlay.matches(':popover-open')) overlay.showPopover();
    }

    function track(target: EventTarget | null) {
        if (source === target || horizontal.dragging || vertical.dragging || target instanceof Node && overlay.contains(target)) return;
        source = target instanceof Element ? target : null;
        schedule();
    }

    overlay.addEventListener('wheel', event => {
        if (!active || event.ctrlKey || event.defaultPrevented) return;
        // 顶层滑块上的滚轮需转交给原来的滚动容器。
        const { element, x, y } = active;
        const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE;
        const pages = event.deltaMode === WheelEvent.DOM_DELTA_PAGE;
        const lineHeight = lines ? Number.parseFloat(getComputedStyle(element).lineHeight) || 16 : 1;
        const shift = event.shiftKey && !event.deltaX;
        element.scrollBy({
            left: x ? (shift ? event.deltaY : event.deltaX) * (pages ? element.clientWidth : lineHeight) : 0,
            top: y && !shift ? event.deltaY * (pages ? element.clientHeight : lineHeight) : 0,
            behavior: 'instant'
        });
        event.preventDefault();
    }, { passive: false });

    root.setAttribute(managed, '');
    document.addEventListener('pointerover', event => track(event.target), { passive: true });
    document.addEventListener('pointermove', event => track(event.target), { passive: true });
    document.addEventListener('pointerout', event => {
        if (event.pointerType === 'mouse' && !event.relatedTarget) track(null);
    }, { passive: true });
    document.addEventListener('focusin', event => track(event.target));
    document.addEventListener('focusout', event => track(event.relatedTarget));
    document.addEventListener('scroll', event => {
        if (source && event.target instanceof Node && event.target.contains(source)) schedule();
    }, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
}
