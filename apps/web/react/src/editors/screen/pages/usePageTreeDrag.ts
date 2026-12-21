import { useRef, useState, type DragEvent } from 'react';
import type { ProjectPage } from '../../../api/projects';
import { pageDropDestination, type PageDropTarget } from './tree';

export function usePageTreeDrag({ pages, folders, disabled, onStart, onMove }: {
    pages: ReadonlyMap<string, ProjectPage>;
    folders: ReadonlySet<string>;
    disabled: boolean;
    onStart: () => void;
    onMove: (pageUid: string, target: PageDropTarget) => void;
}) {
    const dragging = useRef<string | null>(null);
    const [drop, setDrop] = useState<{ key: string; position: 'before' | 'after' | 'inside' } | null>(null);
    const clear = () => { dragging.current = null; setDrop(null); };
    function targetProps(key: string, resolveTarget: (event: DragEvent<HTMLElement>) => PageDropTarget) {
        return {
            'data-drop': !disabled && drop?.key === key ? drop.position : undefined,
            onDragOver(event: DragEvent<HTMLElement>) {
                const target = resolveTarget(event), source = dragging.current;
                if (disabled || !source || !pageDropDestination(pages, folders, source, target)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const position = 'position' in target ? target.position : 'inside';
                setDrop(current => current?.key === key && current.position === position ? current : { key, position });
            },
            onDragLeave(event: DragEvent<HTMLElement>) {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                setDrop(current => current?.key === key ? null : current);
            },
            onDrop(event: DragEvent<HTMLElement>) {
                const source = dragging.current;
                if (!source) return;
                event.preventDefault();
                const target = resolveTarget(event);
                clear();
                if (!disabled && pageDropDestination(pages, folders, source, target)) onMove(source, target);
            },
        };
    }
    return {
        folder(folderId: string | null) {
            return targetProps('folder:' + (folderId ?? ''), () => ({ folderId }));
        },
        page(pageUid: string) {
            return {
                ...targetProps('page:' + pageUid, event => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    return { pageUid, position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' };
                }),
                draggable: !disabled,
                onDragStart(event: DragEvent<HTMLElement>) {
                    if (disabled) { event.preventDefault(); return; }
                    onStart();
                    dragging.current = pageUid;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('application/x-mogl-page', pageUid);
                },
                onDragEnd: clear,
            };
        },
    };
}
