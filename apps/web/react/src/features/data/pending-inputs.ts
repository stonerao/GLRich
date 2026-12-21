import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';

type DeferredInput = HTMLInputElement | HTMLTextAreaElement;

function trackedInput(target: EventTarget | null): DeferredInput | null {
    return (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.hasAttribute('data-mogl-commit-field') ? target : null;
}

export function usePendingInputs(enabled: boolean) {
    const root = useRef<HTMLElement>(null), inputs = useRef(new Map<DeferredInput, string>()), [dirty, setDirty] = useState(false);
    const hasPending = useCallback((except?: DeferredInput) => {
        for (const [input, initialValue] of inputs.current) {
            if (!input.isConnected) { inputs.current.delete(input); continue; }
            if (input !== except && (input.hasAttribute('data-mogl-pending-input') || input === document.activeElement && input.value !== initialValue)) return true;
        }
        return false;
    }, []);
    useLayoutEffect(() => {
        // 切换预设等操作会替换输入框，已移除的草稿不会再触发失焦。
        if (dirty && !hasPending()) setDirty(false);
    });
    const trackFocus = (event: FormEvent<HTMLElement>) => {
        const input = trackedInput(event.target);
        if (enabled && input && (!inputs.current.has(input) || !input.hasAttribute('data-mogl-pending-input'))) inputs.current.set(input, input.value);
    };
    const trackInput = (event: FormEvent<HTMLElement>) => {
        const input = trackedInput(event.target); if (!enabled || !input) return;
        if (!inputs.current.has(input)) inputs.current.set(input, input.defaultValue);
        setDirty(input.value !== inputs.current.get(input) || hasPending(input));
    };
    const trackBlur = (event: FormEvent<HTMLElement>) => {
        const input = trackedInput(event.target); if (!input || !inputs.current.has(input)) return;
        queueMicrotask(() => {
            if (!root.current) return;
            if (!input.isConnected || !input.hasAttribute('data-mogl-pending-input')) inputs.current.delete(input);
            setDirty(hasPending());
        });
    };
    const commitFocused = () => {
        const input = trackedInput(document.activeElement);
        if (input && inputs.current.has(input)) flushSync(() => input.blur());
    };
    // 先让字段接收 onChange，再更新外层状态，避免受控输入在捕获阶段被旧值覆盖。
    return { root, dirty, hasPending, commitFocused, events: { onFocusCapture: trackFocus, onChange: trackInput, onBlur: trackBlur } };
}
