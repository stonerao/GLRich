import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTrigger, IconButton } from '@w3d/ui';

export function CodePopup({ label, focusEditor, children }: { label: string; focusEditor: () => void; children: ReactNode }) {
    const inline = useRef<HTMLDivElement>(null);
    const [surface] = useState(() => {
        const element = document.createElement('div');
        element.className = 'blueprint-code-surface';
        return element;
    });
    useLayoutEffect(() => { inline.current?.append(surface); }, [surface]);
    // 保持 Monaco 的挂载节点不变，展开时保留光标和撤销记录。
    const placeEditor = useCallback((target: HTMLDivElement | null) => {
        (target ?? inline.current)?.append(surface);
    }, [surface]);
    return <Dialog>
        <div className="blueprint-code-editor-toolbar">
            <span>{label}</span>
            <DialogTrigger asChild><IconButton label="放大编辑代码" size="sm" variant="ghost">
                <Maximize2 size={15} aria-hidden="true" />
            </IconButton></DialogTrigger>
        </div>
        <div ref={inline} />
        <DialogContent title={label} className="blueprint-code-popup"
            onInteractOutside={event => event.preventDefault()}
            onOpenAutoFocus={event => {
                focusEditor();
                if (surface.contains(document.activeElement)) event.preventDefault();
            }}>
            <div className="blueprint-code-popup-body" ref={placeEditor} />
        </DialogContent>
        {createPortal(children, surface)}
    </Dialog>;
}
