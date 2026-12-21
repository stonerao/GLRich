import { flushSync } from 'react-dom';

export const inspectorInputError = '请先修正属性面板中的无效输入，或按 Esc 放弃';

export function hasPendingInspectorInput(workspace: HTMLElement | null) {
    return Boolean(workspace?.querySelector('.screen-inspector [data-mogl-pending-input]'));
}

export function commitInspectorInput(workspace: HTMLElement | null) {
    const active = document.activeElement;
    if (!workspace) return true;
    const inInspector = (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && workspace.contains(active) && active.closest('.screen-inspector');
    if (inInspector) flushSync(() => active.blur());
    const pending = workspace.querySelector<HTMLInputElement | HTMLTextAreaElement>('.screen-inspector [data-mogl-pending-input]');
    if (pending) { pending.focus(); return false; }
    if (inInspector && active.isConnected && !active.hasAttribute('data-scene-time-draft') && active.getAttribute('aria-invalid') === 'true') { active.focus(); return false; }
    return true;
}
