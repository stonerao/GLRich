interface OwnedListener {
    target: EventTarget;
    type: string;
    listener: EventListenerOrEventListenerObject;
    wrapped: EventListener;
    capture: boolean;
    signal?: AbortSignal;
    abort?: () => void;
}

export function createScriptResources(assertActive: () => void, report: (reason: unknown) => void, changed: () => void) {
    let disposed = false;
    const timeouts = new Set<number>(), intervals = new Set<number>(), frames = new Set<number>();
    const listeners = new Set<OwnedListener>(), nodes = new Set<Node>(), elements = new WeakMap<HTMLElement, HTMLElement>();
    const forgetListener = (entry: OwnedListener) => {
        listeners.delete(entry);
        if (entry.signal && entry.abort) entry.signal.removeEventListener('abort', entry.abort);
    };
    const releaseListener = (entry: OwnedListener) => {
        entry.target.removeEventListener(entry.type, entry.wrapped, entry.capture);
        forgetListener(entry);
    };
    const invoke = (callback: () => unknown) => {
        if (disposed) return;
        try {
            assertActive();
            const pending = callback();
            changed();
            Promise.resolve(pending).then(() => { if (!disposed) changed(); }, reason => { if (!disposed) report(reason); });
        } catch (reason) { report(reason); }
    };
    const timerCallback = (handler: TimerHandler, args: unknown[]) => {
        if (typeof handler === 'string') return () => new Function(handler)();
        return () => handler(...args);
    };
    const removeListener = (target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
        const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
        for (const entry of listeners) {
            if (entry.target === target && entry.type === type && entry.listener === listener && entry.capture === capture) {
                releaseListener(entry);
                return;
            }
        }
        target.removeEventListener(type, listener, options);
    };
    const addListener = (target: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
        assertActive();
        if (!listener) return;
        const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
        if ([...listeners].some(entry => entry.target === target && entry.type === type && entry.listener === listener && entry.capture === capture)) return;
        const once = typeof options === 'object' && Boolean(options?.once);
        const signal = typeof options === 'object' ? options?.signal : undefined;
        if (signal?.aborted) return;
        const entry: OwnedListener = {
            target, type, listener, capture, signal,
            wrapped: event => {
                if (once) forgetListener(entry);
                invoke(() => typeof listener === 'function' ? listener.call(target, event) : listener.handleEvent(event));
            }
        };
        if (signal) {
            entry.abort = () => forgetListener(entry);
            signal.addEventListener('abort', entry.abort, { once: true });
        }
        listeners.add(entry);
        try { target.addEventListener(type, entry.wrapped, options); }
        catch (reason) { forgetListener(entry); throw reason; }
    };
    const eventMember = (target: EventTarget, key: PropertyKey) => {
        if (key === 'addEventListener') return (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => addListener(target, type, listener, options);
        if (key === 'removeEventListener') return (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => removeListener(target, type, listener, options);
        return undefined;
    };
    const ownedDocument = new Proxy(document, {
        get(target, key) {
            const event = eventMember(target, key);
            if (event) return event;
            const value = Reflect.get(target, key, target);
            if (typeof key === 'string' && ['createElement', 'createElementNS', 'createTextNode', 'createComment'].includes(key)) {
                return (...args: unknown[]) => {
                    assertActive();
                    const node = value.apply(target, args) as Node;
                    nodes.add(node);
                    return node;
                };
            }
            return typeof value === 'function' ? value.bind(target) : value;
        }
    });
    const bindings = {
        document: ownedDocument,
        addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
            addListener(window, type, listener, options);
        },
        removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) {
            removeListener(window, type, listener, options);
        },
        setTimeout(handler: TimerHandler, delay?: number, ...args: unknown[]) {
            assertActive();
            const callback = timerCallback(handler, args);
            const id = window.setTimeout(() => { timeouts.delete(id); invoke(callback); }, delay);
            timeouts.add(id);
            return id;
        },
        clearTimeout(id: number) { window.clearTimeout(id); timeouts.delete(id); },
        setInterval(handler: TimerHandler, delay?: number, ...args: unknown[]) {
            assertActive();
            const id = window.setInterval(() => invoke(timerCallback(handler, args)), delay);
            intervals.add(id);
            return id;
        },
        clearInterval(id: number) { window.clearInterval(id); intervals.delete(id); },
        requestAnimationFrame(callback: FrameRequestCallback) {
            assertActive();
            const id = window.requestAnimationFrame(time => { frames.delete(id); invoke(() => callback(time)); });
            frames.add(id);
            return id;
        },
        cancelAnimationFrame(id: number) { window.cancelAnimationFrame(id); frames.delete(id); }
    };
    return {
        bindings,
        element(element?: HTMLElement) {
            if (!element) return undefined;
            let proxy = elements.get(element);
            if (!proxy) {
                proxy = new Proxy(element, {
                    get(target, key) {
                        const event = eventMember(target, key);
                        if (event) return event;
                        const value = Reflect.get(target, key, target);
                        return typeof value === 'function' ? value.bind(target) : value;
                    },
                    set(target, key, value) { assertActive(); return Reflect.set(target, key, value, target); }
                });
                elements.set(element, proxy);
            }
            return proxy;
        },
        dispose() {
            disposed = true;
            timeouts.forEach(id => window.clearTimeout(id));
            intervals.forEach(id => window.clearInterval(id));
            frames.forEach(id => window.cancelAnimationFrame(id));
            listeners.forEach(releaseListener);
            nodes.forEach(node => node.parentNode?.removeChild(node));
            timeouts.clear(); intervals.clear(); frames.clear(); listeners.clear(); nodes.clear();
        }
    };
}
