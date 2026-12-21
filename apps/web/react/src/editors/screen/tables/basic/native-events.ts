import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { DataRecord } from '@w3d/screen-core';

export const isTableEvent = (key: string) => /^on[^a-z]/.test(key);

type EventHandler = (event: Event) => unknown;
interface Binding { type: string; options: AddEventListenerOptions; invoke: EventListener; value: unknown; attached: number }

let cachedTimestamp = 0;
function eventTimestamp() {
    if (!cachedTimestamp) {
        cachedTimestamp = Date.now();
        void Promise.resolve().then(() => { cachedTimestamp = 0; });
    }
    return cachedTimestamp;
}

function eventName(key: string) {
    const options: AddEventListenerOptions = {};
    let name = key, match: RegExpMatchArray | null;
    while ((match = name.match(/(Once|Passive|Capture)$/)) && !/^on:?(Once|Passive|Capture)$/.test(name)) {
        const option = match[1].toLowerCase() as 'once' | 'passive' | 'capture';
        options[option] = true;
        name = name.slice(0, -match[1].length);
    }
    const type = name[2] === ':' ? name.slice(3) : name.slice(2).replace(/\B([A-Z])/g, '-$1').toLowerCase();
    return { type, options };
}

function dispatch(value: unknown, event: Event) {
    if (!Array.isArray(value)) {
        if (typeof value === 'function') (value as EventHandler)(event);
        return;
    }
    const original = event.stopImmediatePropagation;
    let stopped = false;
    event.stopImmediatePropagation = () => { stopped = true; original.call(event); };
    try {
        for (const handler of value.slice()) {
            if (stopped) break;
            if (typeof handler === 'function') (handler as EventHandler)(event);
        }
    } finally {
        event.stopImmediatePropagation = original;
    }
}

export function useTableNativeEvents(element: RefObject<HTMLElement | null>, attributes: DataRecord) {
    const bindings = useRef(new Map<string, Binding>()), owner = useRef<HTMLElement | null>(null);
    const clear = () => {
        if (owner.current) for (const binding of bindings.current.values()) owner.current.removeEventListener(binding.type, binding.invoke, binding.options);
        bindings.current.clear();
        owner.current = null;
    };
    useLayoutEffect(() => {
        const target = element.current;
        if (owner.current !== target) { clear(); owner.current = target; }
        if (!target) return;
        const next = Object.fromEntries(Object.entries(attributes).filter(([key]) => isTableEvent(key) && !key.startsWith('onVnode') && !key.startsWith('onUpdate:')));
        for (const [key, binding] of bindings.current) {
            if (!next[key]) {
                target.removeEventListener(binding.type, binding.invoke, binding.options);
                bindings.current.delete(key);
            }
        }
        for (const [key, value] of Object.entries(next)) {
            if (!value) continue;
            const binding = bindings.current.get(key);
            if (binding) binding.value = value;
            else {
                const { type, options } = eventName(key), created: Binding = { type, options, value, attached: eventTimestamp(), invoke: event => {
                    // 与旧渲染器共享事件时间，避免冒泡途中新增的监听器处理同一次事件。
                    const stamped = event as Event & { _vts?: number };
                    if (!stamped._vts) stamped._vts = Date.now();
                    else if (stamped._vts <= created.attached) return;
                    dispatch(created.value, event);
                } };
                bindings.current.set(key, created);
                target.addEventListener(type, created.invoke, options);
            }
        }
    });
    useLayoutEffect(() => clear, [element]);
}
