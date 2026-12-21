import { useEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { useRenderStatus } from '../runtime/health';
import { EarthController, type EarthState } from './Controller';
import './style.css';

export function ThreeEarthRenderer({ component, dataState, onController }: ScreenRendererProps & { onController?: (controller: EarthController | null) => void }) {
    const host = useRef<HTMLDivElement>(null), controller = useRef<EarthController | null>(null), callback = useRef(onController); callback.current = onController;
    const [retry, setRetry] = useState(0), [state, setState] = useState<EarthState>({ loading: true, error: '', invalid: 0, points: 0, flights: 0 });
    const data = dataState?.error ? null : component.option.dataset, signature = JSON.stringify(data), latest = useRef(data); latest.current = data;
    useEffect(() => {
        if (!host.current) return; let current: EarthController | null = null;
        try { setState({ loading: true, error: '', invalid: 0, points: 0, flights: 0 }); current = new EarthController(host.current, setState); controller.current = current; current.updateData(latest.current); callback.current?.(current); }
        catch (reason) { setState({ loading: false, error: reason instanceof Error ? reason.message : '三维地球启动失败', invalid: 0, points: 0, flights: 0 }); }
        return () => { current?.dispose(); controller.current = null; callback.current?.(null); };
    }, [component.id, retry]);
    useEffect(() => { controller.current?.updateData(data); }, [component.id, retry, signature]);
    const error = state.error || dataState?.error || ''; useRenderStatus(error, state.loading || dataState?.loading === true);
    return <div className="screen-three-earth" aria-label="三维地球" data-earth-ready={Boolean(controller.current) && !state.loading && !error && !dataState?.loading || undefined}><div ref={host} className="screen-three-earth-surface" />
        {(state.loading || dataState?.loading) && <div className="screen-three-earth-message" role="status">正在加载地球…</div>}
        {error && <div className="screen-three-earth-message screen-three-earth-error" role="status">{error}{state.error && <Button size="sm" onClick={() => setRetry(value => value + 1)}>重新加载</Button>}</div>}
        {!error && state.invalid > 0 && <div className="screen-three-earth-message" role="status">{state.invalid} 个点位坐标未配置或超出范围</div>}
    </div>;
}
