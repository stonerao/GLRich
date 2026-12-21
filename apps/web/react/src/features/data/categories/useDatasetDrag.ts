import { useRef, useState, type DragEvent, type HTMLAttributes } from 'react';
import type { Dataset } from '../dataset';

const dragType = 'application/x-glrich-dataset-selection';
const copyModifier = (event: DragEvent) => event.ctrlKey || event.altKey;

export function useDatasetDrag(drop: (items: Dataset[], target: string | null, copy: boolean) => void) {
    const dragging = useRef<Dataset[]>([]);
    const [hover, setHover] = useState<string>();
    function clear() { dragging.current = []; setHover(undefined); }
    function rowProps(items: Dataset[]): HTMLAttributes<HTMLTableRowElement> {
        return {
            draggable: true,
            title: '拖到分类以移动，按住 Ctrl 或 Alt 拖动以复制',
            onDragStart(event) {
                dragging.current = items;
                event.dataTransfer.setData(dragType, String(items.length));
                event.dataTransfer.effectAllowed = 'copyMove';
            },
            onDragEnd: clear
        };
    }
    function targetProps(id: string) {
        return {
            'data-drop-target': hover === id || undefined,
            onDragOver(event: DragEvent<HTMLElement>) {
                if (!dragging.current.length || !event.dataTransfer.types.includes(dragType)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = copyModifier(event) ? 'copy' : 'move';
                setHover(id);
            },
            onDragLeave(event: DragEvent<HTMLElement>) {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                setHover(previous => previous === id ? undefined : previous);
            },
            onDrop(event: DragEvent<HTMLElement>) {
                const items = dragging.current;
                if (!items.length || !event.dataTransfer.types.includes(dragType)) return;
                event.preventDefault();
                clear();
                drop(items, id === 'unfiled' ? null : id, copyModifier(event));
            }
        };
    }
    return { rowProps, targetProps, hover };
}
