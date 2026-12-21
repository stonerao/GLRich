import type { FeedbackService, ToastOptions } from '@w3d/ui';

export function createEventFeedback(service: FeedbackService) {
    const owned = new Map<string, Set<number>>();
    const detach = service.attach();
    const unsubscribe = service.subscribe(() => {
        const visible = new Set(service.getSnapshot().toasts.map(toast => toast.id));
        for (const [componentId, ids] of owned) {
            for (const id of ids) if (!visible.has(id)) ids.delete(id);
            if (!ids.size) owned.delete(componentId);
        }
    });
    const clear = (componentId?: string) => {
        const components = componentId === undefined ? [...owned.keys()] : [componentId];
        for (const id of components) {
            const toasts = owned.get(id);
            owned.delete(id);
            toasts?.forEach(toastId => service.removeToast(toastId));
        }
    };
    return {
        show(componentId: string, options: ToastOptions) {
            const id = service.addToast(options);
            const toasts = owned.get(componentId) || new Set<number>();
            toasts.add(id);
            owned.set(componentId, toasts);
        },
        clear,
        dispose() {
            unsubscribe();
            clear();
            detach();
        }
    };
}
