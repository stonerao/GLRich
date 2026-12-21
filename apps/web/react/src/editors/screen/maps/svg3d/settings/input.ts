import { flushSync } from 'react-dom';

export function commitMapInputs(container: HTMLElement | null) {
    if (!container) return true;
    const active = document.activeElement;
    if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && container.contains(active)) flushSync(() => active.blur());
    const pending = container.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-mogl-pending-input], [data-mogl-commit-field][aria-invalid="true"]');
    if (!pending) return true;
    pending.focus();
    return false;
}
