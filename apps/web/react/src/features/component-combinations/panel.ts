import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { record } from '@w3d/screen-core';
import { editorStorageKey, readEditorStorage } from '../../shared/editor-storage';

const clampWidth = (width: number) => Math.max(300, Math.min(600, width));
function readSettings(name: 'panel' | 'chartLayout' = 'panel') {
    try { return record(JSON.parse(readEditorStorage(name) || '{}')); }
    catch { return {}; }
}
function initialPanel() {
    const saved = readSettings();
    return { width: typeof saved.rightPanelWidth === 'number' && Number.isFinite(saved.rightPanelWidth) ? clampWidth(saved.rightPanelWidth) : 350,
        collapsed: typeof saved.rightPanelCollapsed === 'boolean' ? saved.rightPanelCollapsed : readSettings('chartLayout').details === true };
}
export function useCombinationDetails(onError: (message: string) => void) {
    const [panel, setPanel] = useState(initialPanel), [resizing, setResizing] = useState(false);
    const drag = useRef<{ pointerId: number; startX: number; width: number } | null>(null);
    useEffect(() => {
        try { localStorage.setItem(editorStorageKey('panel'), JSON.stringify({ ...readSettings(), rightPanelWidth: panel.width, rightPanelCollapsed: panel.collapsed })); }
        catch { onError('属性面板设置无法保存在当前浏览器中'); }
    }, [panel, onError]);
    const stop = (event: PointerEvent<HTMLElement>) => {
        drag.current = null; setResizing(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    };
    const keyResize = (event: KeyboardEvent<HTMLElement>) => {
        const steps: Record<string, number> = { ArrowLeft: panel.width + (event.shiftKey ? 50 : 10), ArrowRight: panel.width - (event.shiftKey ? 50 : 10), Home: 300, End: 600 };
        if (!(event.key in steps)) return;
        event.preventDefault(); setPanel(previous => ({ ...previous, width: clampWidth(steps[event.key]) }));
    };
    return { ...panel, resizing, toggle: () => setPanel(previous => ({ ...previous, collapsed: !previous.collapsed })), resizeProps: {
        onPointerDown: (event: PointerEvent<HTMLElement>) => {
            if (event.button !== 0) return;
            event.preventDefault(); drag.current = { pointerId: event.pointerId, startX: event.clientX, width: panel.width };
            event.currentTarget.setPointerCapture(event.pointerId); setResizing(true);
        },
        onPointerMove: (event: PointerEvent<HTMLElement>) => {
            const start = drag.current;
            if (start?.pointerId === event.pointerId) setPanel(previous => ({ ...previous, width: clampWidth(start.width + start.startX - event.clientX) }));
        },
        onPointerUp: stop, onPointerCancel: stop, onLostPointerCapture: stop, onKeyDown: keyResize
    } };
}
