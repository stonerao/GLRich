import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { editorStorageKey, readEditorStorage } from '../../../shared/editor-storage';
import { CHART_AI_COMMAND_EVENT, type ChartAICommandDetail } from './chart-command';

export type PagePanelTab = 'pages' | 'layers' | 'components' | 'variables' | 'data' | 'resources';
const storageKey = editorStorageKey('panel');
const validTab = (value: unknown): value is PagePanelTab => ['pages', 'layers', 'components', 'variables', 'data', 'resources'].includes(String(value));
const clampWidth = (width: number) => Math.max(200, Math.min(500, width));

function storedPanel(): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(readEditorStorage('panel') || '{}');
        return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

export function readPagePanel() {
    const saved = storedPanel();
    return {
        width: typeof saved.leftPanelWidth === 'number' && Number.isFinite(saved.leftPanelWidth) ? clampWidth(saved.leftPanelWidth) : 280,
        collapsed: saved.leftPanelCollapsed === true,
        tab: validTab(saved.activeTab) ? saved.activeTab : 'pages' as PagePanelTab
    };
}

export function usePagePanel(onError: (message: string) => void) {
    const [panel, setPanel] = useState(readPagePanel);
    const [resizing, setResizing] = useState(false);
    const drag = useRef<{ pointerId: number; startX: number; width: number } | null>(null);
    useEffect(() => {
        try {
            localStorage.setItem(storageKey, JSON.stringify({ ...storedPanel(), leftPanelWidth: panel.width, leftPanelCollapsed: panel.collapsed, activeTab: panel.tab }));
        } catch { onError('侧栏设置无法保存在当前浏览器中'); }
    }, [panel, onError]);
    const openTab = useCallback((tab: PagePanelTab) => setPanel(previous => ({ ...previous, collapsed: false, tab })), []);
    useEffect(() => {
        const handle = (event: Event) => {
            const detail = (event as CustomEvent<ChartAICommandDetail>).detail;
            if (detail?.action !== 'panel:open' || !detail.tab || detail.handled || !validTab(detail.tab)) return;
            setPanel(previous => ({ ...previous, collapsed: false, tab: detail.tab as PagePanelTab }));
            detail.handled = true;
        };
        window.addEventListener(CHART_AI_COMMAND_EVENT, handle);
        return () => window.removeEventListener(CHART_AI_COMMAND_EVENT, handle);
    }, []);
    const stopResize = (event: PointerEvent<HTMLElement>) => {
        drag.current = null; setResizing(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    };
    const keyResize = (event: KeyboardEvent<HTMLElement>) => {
        const steps: Record<string, number> = { ArrowLeft: panel.width - (event.shiftKey ? 50 : 10), ArrowRight: panel.width + (event.shiftKey ? 50 : 10), Home: 200, End: 500 };
        if (!(event.key in steps)) return;
        event.preventDefault(); setPanel(previous => ({ ...previous, width: clampWidth(steps[event.key]) }));
    };
    return { ...panel, resizing, openTab,
        selectTab: (tab: string) => { if (validTab(tab)) openTab(tab); },
        toggle: () => setPanel(previous => ({ ...previous, collapsed: !previous.collapsed })),
        resizeProps: {
            onPointerDown: (event: PointerEvent<HTMLElement>) => {
                if (event.button !== 0) return;
                event.preventDefault(); drag.current = { pointerId: event.pointerId, startX: event.clientX, width: panel.width };
                event.currentTarget.setPointerCapture(event.pointerId); setResizing(true);
            },
            onPointerMove: (event: PointerEvent<HTMLElement>) => {
                const start = drag.current;
                if (start?.pointerId === event.pointerId) setPanel(previous => ({ ...previous, width: clampWidth(start.width + event.clientX - start.startX) }));
            },
            onPointerUp: stopResize, onPointerCancel: stopResize, onLostPointerCapture: stopResize, onKeyDown: keyResize
        }
    };
}
