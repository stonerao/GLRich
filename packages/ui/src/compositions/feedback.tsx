import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';
import { Dialog, DialogContent } from '../primitives/dialog.js';
import { Button, IconButton } from '../primitives/button.js';
import { Spinner } from '../primitives/input.js';
import { usePortalContainer } from '../provider.js';
import { createFeedbackService, type ConfirmationOptions, type FeedbackService } from './feedback-store.js';

const FeedbackContext = createContext<FeedbackService | null>(null);
export function ConfirmDialog({ open, onOpenChange, title = '确认', message, confirmText = '确定', cancelText = '取消', variant = 'default', type = 'confirm', onConfirm }: {
    open: boolean; onOpenChange(open: boolean): void; title?: string; message: ReactNode; confirmText?: string; cancelText?: string; variant?: 'default' | 'danger' | 'warning'; type?: 'confirm' | 'alert'; onConfirm?(): boolean | void | Promise<boolean | void>;
}) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), mounted = useRef(false), pending = useRef(false), generation = useRef(0);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => { generation.current++; if (!open) { setError(''); setBusy(false); pending.current = false; } }, [open]);
    const confirm = async () => {
        if (pending.current) return; const turn = generation.current; pending.current = true; setBusy(true); setError('');
        try { const accepted = await onConfirm?.(); if (mounted.current && generation.current === turn && accepted !== false) onOpenChange(false); }
        catch (reason) { if (mounted.current && generation.current === turn) setError(reason instanceof Error ? reason.message : '操作未完成'); }
        finally { if (generation.current === turn) { pending.current = false; if (mounted.current) setBusy(false); } }
    };
    return <Dialog open={open} onOpenChange={value => { if (!busy && (value || type !== 'alert')) onOpenChange(value); }}><DialogContent title={title} showClose={false} onEscapeKeyDown={event => { if (busy || type === 'alert') event.preventDefault(); }} onInteractOutside={event => { if (busy || type === 'alert') event.preventDefault(); }}>
        <p className="mogl-confirm-message">{message}</p>{error && <p className="mogl-field-error" role="alert">{error}</p>}<div className="mogl-confirm-actions">{type === 'confirm' && <Button disabled={busy} onClick={() => onOpenChange(false)}>{cancelText}</Button>}<Button variant={variant === 'danger' ? 'danger' : 'primary'} disabled={busy} onClick={() => { void confirm(); }}>{busy && <Spinner label="正在处理" />}{confirmText}</Button></div>
    </DialogContent></Dialog>;
}
export function FeedbackProvider({ children }: { children: ReactNode }) {
    const [service] = useState(createFeedbackService), state = useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot), container = usePortalContainer();
    useEffect(() => service.attach(), [service]);
    const icons = { success: CircleCheck, error: CircleX, warning: TriangleAlert, info: Info };
    return <FeedbackContext value={service}>{children}{state.confirmation && <ConfirmDialog key={state.confirmation.id} {...state.confirmation} open onConfirm={() => service.answer(true, state.confirmation!.id)} onOpenChange={open => { if (!open) service.answer(false, state.confirmation!.id); }} />}
        {typeof document !== 'undefined' && state.toasts.length > 0 && createPortal(<section className="mogl-toast-region" aria-label="通知">{state.toasts.map(toast => { const Icon = icons[toast.type || 'info']; return <article key={toast.id} className="mogl-toast" data-tone={toast.type} role={toast.type === 'error' ? 'alert' : 'status'}><Icon size={18} aria-hidden="true" /><button className="mogl-toast-message" onClick={() => service.removeToast(toast.id)}>{toast.title && <strong>{toast.title}</strong>}<span>{toast.message}</span></button><IconButton label={'关闭通知' + (toast.title ? '：' + toast.title : '')} size="sm" variant="ghost" onClick={() => service.removeToast(toast.id)}><X size={14} /></IconButton></article>; })}</section>, container || document.body)}
    </FeedbackContext>;
}
export function FeedbackScope({ children }: { children: ReactNode }) { const service = useContext(FeedbackContext); return service ? children : <FeedbackProvider>{children}</FeedbackProvider>; }
export function useToast() { const service = useContext(FeedbackContext); if (!service) throw new Error('通知需要 UIProvider 或 FeedbackScope'); return service; }
export function useConfirm() {
    const service = useToast(), lifetime = useRef(new AbortController());
    useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort(); }, [service]);
    return useMemo(() => {
        const options = (value: ConfirmationOptions = {}) => ({ ...value, signal: value.signal ? AbortSignal.any([lifetime.current.signal, value.signal]) : lifetime.current.signal });
        return { confirm: (message: string, value?: ConfirmationOptions) => service.confirm(message, options(value)), alert: (message: string, value?: ConfirmationOptions) => service.alert(message, options(value)), danger: (message: string, value?: ConfirmationOptions) => service.danger(message, options(value)) };
    }, [service]);
}
