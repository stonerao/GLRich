import { createContext, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import * as Primitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { IconButton } from './button.js';
import { FormDensity, OverlayDepth, useOverlayAppearance, useOverlayDepth, usePortalContainer } from '../provider.js';
import { cx } from '../utils.js';

const DialogOpener = createContext<HTMLElement | null>(null);

export function Dialog(props: ComponentProps<typeof Primitive.Root>) {
    const opener = useRef<HTMLElement | null>(null);
    const wasOpen = useRef(false);
    if (props.open && !wasOpen.current && typeof document !== 'undefined') {
        const active = document.activeElement;
        opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    wasOpen.current = props.open === true;
    useEffect(() => {
        if (!props.open) return;
        const target = opener.current;
        return () => {
            if (target) requestAnimationFrame(() => {
                if (document.activeElement === document.body && target.isConnected) target.focus({ preventScroll: true });
            });
        };
    }, [props.open]);
    return <DialogOpener value={opener.current}><Primitive.Root {...props} /></DialogOpener>;
}
export const DialogTrigger = Primitive.Trigger;
export const DialogClose = Primitive.Close;

export function DialogContent({ title, description, children, className, style, showClose = true, portalContainer, overlayStyle, headerProps, headerActions, onEscapeKeyDown, onOpenAutoFocus, onCloseAutoFocus, ...props }:
    Omit<ComponentProps<typeof Primitive.Content>, 'title'> & { title: ReactNode; description?: ReactNode; showClose?: boolean; portalContainer?: HTMLElement | null; overlayStyle?: ComponentProps<'div'>['style']; headerProps?: ComponentProps<'header'> & { 'data-draggable'?: boolean }; headerActions?: ReactNode }) {
    const container = usePortalContainer();
    const depth = useOverlayDepth(), appearance = useOverlayAppearance(), formDensity = useContext(FormDensity);
    const controlledOpener = useContext(DialogOpener);
    const returnFocus = useRef<HTMLElement | null>(null);
    return (
        <Primitive.Portal container={portalContainer ?? container}>
            <Primitive.Overlay className="mogl-dialog-overlay" style={{ zIndex: `calc(var(--mogl-z-modal) + ${depth * 10})`, ...overlayStyle }} />
            <Primitive.Content className={cx('mogl-dialog', className)} data-mogl-form-density={formDensity} style={{ ...appearance, ...style, zIndex: style?.zIndex ?? `calc(var(--mogl-z-modal) + ${depth * 10 + 1})` }} {...props}
                onOpenAutoFocus={event => {
                    const opener = document.activeElement;
                    returnFocus.current = opener instanceof HTMLElement && opener !== document.body ? opener : null;
                    onOpenAutoFocus?.(event);
                }}
                onCloseAutoFocus={event => {
                    onCloseAutoFocus?.(event);
                    const opener = controlledOpener ?? returnFocus.current;
                    if (!event.defaultPrevented && opener?.isConnected) {
                        opener.focus({ preventScroll: true });
                        if (document.activeElement === opener) event.preventDefault();
                    }
                }}
                onEscapeKeyDown={event => {
                    onEscapeKeyDown?.(event);
                    if (event.target instanceof HTMLElement && event.target.closest('[data-mogl-escape-cancel]')) event.preventDefault();
                }}>
                <OverlayDepth value={depth + 1}>
                <header {...headerProps} className={cx('mogl-dialog-header', headerProps?.className)}>
                    <Primitive.Title className="mogl-dialog-title">{title}</Primitive.Title>
                    {headerActions ? <div className="mogl-dialog-header-actions">{headerActions}{showClose && <Primitive.Close asChild><IconButton label="关闭" variant="ghost"><X size={16} /></IconButton></Primitive.Close>}</div>
                        : showClose && <Primitive.Close asChild><IconButton label="关闭" variant="ghost"><X size={16} /></IconButton></Primitive.Close>}
                </header>
                <Primitive.Description className={description ? 'mogl-dialog-description' : 'mogl-visually-hidden'}>
                    {description ?? '完成操作后可关闭此对话框。'}
                </Primitive.Description>
                {children}
                </OverlayDepth>
            </Primitive.Content>
        </Primitive.Portal>
    );
}
