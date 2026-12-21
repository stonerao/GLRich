export interface ConfirmationOptions { title?: string; confirmText?: string; cancelText?: string; variant?: 'default' | 'danger' | 'warning'; signal?: AbortSignal }
export interface ConfirmationRequest extends Omit<ConfirmationOptions, 'signal'> { id: number; message: string; type: 'confirm' | 'alert' }
export interface ToastOptions { message: string; title?: string; type?: 'success' | 'error' | 'warning' | 'info'; duration?: number }
export interface ToastRecord extends ToastOptions { id: number }
export function createFeedbackService() {
    let snapshot: { confirmation: ConfirmationRequest | null; toasts: ToastRecord[] } = { confirmation: null, toasts: [] }, id = 0, presenters = 0;
    let pending: { id: number; resolve(value: boolean): void; signal?: AbortSignal; abort(): void } | null = null;
    const listeners = new Set<() => void>(), timers = new Map<number, ReturnType<typeof setTimeout>>();
    const publish = (next: typeof snapshot) => { snapshot = next; for (const listener of listeners) listener(); };
    function answer(value: boolean, requestId = pending?.id) {
        if (!pending || pending.id !== requestId) return;
        const request = pending; pending = null; request.signal?.removeEventListener('abort', request.abort);
        publish({ ...snapshot, confirmation: null }); request.resolve(value);
    }
    function request(message: string, options: ConfirmationOptions = {}, type: 'confirm' | 'alert' = 'confirm') {
        if (!presenters || options.signal?.aborted) return Promise.resolve(false);
        answer(false);
        return new Promise<boolean>(resolve => {
            const requestId = ++id, abort = () => answer(false, requestId);
            pending = { id: requestId, resolve, signal: options.signal, abort }; options.signal?.addEventListener('abort', abort, { once: true });
            publish({ ...snapshot, confirmation: { id: requestId, message, type, title: options.title || (type === 'alert' ? '提示' : '确认'), confirmText: options.confirmText || '确定', cancelText: options.cancelText || '取消', variant: options.variant || 'default' } });
        });
    }
    function removeToast(toastId: number) { const timer = timers.get(toastId); if (timer !== undefined) clearTimeout(timer); timers.delete(toastId); publish({ ...snapshot, toasts: snapshot.toasts.filter(toast => toast.id !== toastId) }); }
    function clearAll() { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); publish({ ...snapshot, toasts: [] }); }
    function addToast(options: ToastOptions) {
        const toastId = ++id; if (!presenters) return toastId;
        const toast = { ...options, id: toastId, type: options.type || 'info', duration: options.duration ?? 3000 };
        publish({ ...snapshot, toasts: [...snapshot.toasts, toast] });
        if (toast.duration > 0) timers.set(toastId, setTimeout(() => removeToast(toastId), toast.duration));
        return toastId;
    }
    return {
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, getSnapshot: () => snapshot,
        attach() { presenters++; let released = false; return () => { if (!released) { released = true; if (--presenters === 0) { answer(false); clearAll(); } } }; },
        confirm: request, alert: (message: string, options?: ConfirmationOptions) => request(message, options, 'alert').then(() => undefined),
        danger: (message: string, options: ConfirmationOptions = {}) => request(message, { title: '危险操作', confirmText: '删除', ...options, variant: 'danger' }),
        answer, addToast, removeToast, clearAll,
        success: (message: string, title?: string) => addToast({ type: 'success', message, title }), error: (message: string, title?: string) => addToast({ type: 'error', message, title }),
        warning: (message: string, title?: string) => addToast({ type: 'warning', message, title }), info: (message: string, title?: string) => addToast({ type: 'info', message, title })
    };
}
export type FeedbackService = ReturnType<typeof createFeedbackService>;
