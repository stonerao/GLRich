import { useRef, useState, type ReactNode } from 'react';
import { Dialog, DialogContent } from '../primitives/dialog.js';

export interface ModalProps {
    open: boolean;
    onOpenChange(open: boolean): void;
    onClose?(): void;
    title: ReactNode;
    description?: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    width?: string;
    showClose?: boolean;
    closeOnClickOutside?: boolean;
    draggable?: boolean;
    position?: 'center' | 'top-right';
    nonBlocking?: boolean;
    teleportTo?: string | HTMLElement;
    zIndex?: number;
    className?: string;
}

function OpenModal({ onOpenChange, onClose, title, description, children, footer, width = '500px', showClose = true,
    closeOnClickOutside = true, draggable = true, position = 'center', nonBlocking = false, teleportTo, zIndex, className }: ModalProps) {
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const drag = useRef<{ pointerId: number; x: number; y: number; start: typeof offset } | null>(null);
    const container = typeof teleportTo === 'string' ? document.querySelector<HTMLElement>(teleportTo) : teleportTo;
    const close = (next: boolean) => {
        onOpenChange(next);
        if (!next) onClose?.();
    };
    const finishDrag = () => { drag.current = null; };
    return <Dialog open modal={!nonBlocking} onOpenChange={close}>
        <DialogContent title={title} description={description} showClose={showClose} portalContainer={container}
            className={['mogl-modal', className].filter(Boolean).join(' ')} style={{ width, zIndex,
                left: position === 'top-right' ? 'auto' : '50%', right: position === 'top-right' ? 12 : undefined,
                top: position === 'top-right' ? 12 : '50%',
                transform: (position === 'center' ? 'translate(-50%, -50%) ' : '') + `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
            overlayStyle={zIndex === undefined ? undefined : { zIndex: zIndex - 1 }}
            onInteractOutside={event => { if (nonBlocking || !closeOnClickOutside) event.preventDefault(); }}
            headerProps={{ 'data-draggable': draggable || undefined, onPointerDown: event => {
                if (!draggable || event.button !== 0 || (event.target as HTMLElement).closest('button,input,textarea,select,a,[role="button"]')) return;
                event.preventDefault();
                drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: offset };
                event.currentTarget.setPointerCapture(event.pointerId);
            }, onPointerMove: event => {
                const current = drag.current;
                if (!current || current.pointerId !== event.pointerId) return;
                setOffset({ x: current.start.x + event.clientX - current.x, y: current.start.y + event.clientY - current.y });
            }, onPointerUp: finishDrag, onPointerCancel: finishDrag, onLostPointerCapture: finishDrag }}>
            <div className="mogl-modal-body">{children}</div>
            {footer && <footer className="mogl-modal-footer">{footer}</footer>}
        </DialogContent>
    </Dialog>;
}

export function Modal(props: ModalProps) {
    return props.open && typeof document !== 'undefined' ? <OpenModal {...props} /> : null;
}
