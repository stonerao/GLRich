import { createContext, useContext, useEffect, useRef, type ReactNode, type SyntheticEvent } from 'react';
import { EmptyState } from '@w3d/ui';
import './echarts-view.css';

export type ChartDataStatus = 'ok' | 'loading' | 'empty' | 'error' | 'missingModelId';
export interface ChartDataState { status: ChartDataStatus; message?: string }
export const ChartOverlayContext = createContext({ editing: false, loading: false });
const blockedEvents = ['click', 'dblclick', 'pointerdown', 'mousedown', 'mouseup', 'contextmenu', 'wheel'];
const messages = { empty: '暂无数据', error: '加载失败', missingModelId: '请先配置数据源' };

export function ChartEmptyOverlay({ state, blockInteraction, stopPropagation, action }: {
    state: ChartDataState; blockInteraction?: boolean; stopPropagation?: boolean; action?: ReactNode;
}) {
    const { editing, loading } = useContext(ChartOverlayContext), element = useRef<HTMLDivElement>(null);
    const blocks = blockInteraction ?? !editing, stops = stopPropagation ?? !editing;
    const visible = !loading && (state.status === 'empty' || state.status === 'error' || state.status === 'missingModelId');
    useEffect(() => {
        const host = element.current;
        if (!host || !visible || !blocks || !stops) return;
        const swallow = (event: Event) => {
            if (event.target instanceof Element && event.target.closest('[data-chart-overlay-action]')) return;
            event.preventDefault(); event.stopPropagation();
        };
        for (const name of blockedEvents) host.addEventListener(name, swallow, { passive: false });
        return () => { for (const name of blockedEvents) host.removeEventListener(name, swallow); };
    }, [visible, blocks, stops]);
    if (!visible) return null;
    const swallowAction = (event: SyntheticEvent) => {
        if (blocks && stops) event.stopPropagation();
    };
    return <div ref={element} className="screen-chart-overlay" data-chart-status={state.status} data-blocking={blocks || undefined} role={state.status === 'error' ? 'alert' : undefined}
        onClick={swallowAction} onDoubleClick={swallowAction} onPointerDown={swallowAction} onMouseDown={swallowAction} onMouseUp={swallowAction} onContextMenu={swallowAction}>
        <EmptyState title={state.message || messages[state.status as keyof typeof messages]} action={action && <div data-chart-overlay-action>{action}</div>} />
    </div>;
}
