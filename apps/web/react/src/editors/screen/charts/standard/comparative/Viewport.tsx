import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'echarts/core';
import { Button } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { EChartsView, type ChartEvents, type ChartInstance } from '../../../runtime/EChartsView';
import { comparativeWindow, comparativeWindowOption, type TextSize } from './model';
import './styles.css';

function measure(text: string, style: DataRecord) {
    const font = `${style.fontStyle || 'normal'} ${style.fontWeight || 'normal'} ${style.fontSize ?? 12}px ${style.fontFamily || 'sans-serif'}`;
    return format.getTextRect(text, font, 'center', 'middle',
        style.padding as Parameters<typeof format.getTextRect>[4],
        style.rich as Parameters<typeof format.getTextRect>[5], false,
        typeof style.lineHeight === 'number' ? style.lineHeight : undefined);
}

type GridChart = { getModel(): { getComponent(type: string, index: number): { coordinateSystem?: { getRect(): TextSize } } | undefined } };

export function ComparativeViewport({ option, theme, renderer, label, empty, events, interactive, interactionKey }: {
    option: DataRecord; theme: DataRecord; renderer: 'canvas' | 'svg'; label: string; empty: boolean; events?: ChartEvents; interactive: boolean; interactionKey?: string;
}) {
    const chart = useRef<ChartInstance | null>(null);
    const [plot, setPlot] = useState<TextSize>({ width: 0, height: 0 });
    const [position, setPosition] = useState(0);
    const identity = useRef(interactionKey);
    useEffect(() => { identity.current = interactionKey; setPosition(0); }, [interactionKey]);
    const window = useMemo(() => comparativeWindow(option, plot, measure), [option, plot]);
    const first = Math.max(0, Math.min(identity.current === interactionKey ? position : 0, window.total - window.count));
    const { axis, total, count, active, categoryZoom } = window;
    const visible = useMemo(() => comparativeWindowOption(option, { axis, total, count, active, categoryZoom }, first), [option, axis, total, count, active, categoryZoom, first]);
    const onChart = useCallback((instance: ChartInstance | null) => { chart.current = instance; }, []);
    const finished = () => {
        const grid = (chart.current as unknown as GridChart | null)?.getModel().getComponent('grid', 0)?.coordinateSystem;
        if (grid) {
            const size = grid.getRect();
            setPlot(before => Math.abs(before.width - size.width) < 1 && Math.abs(before.height - size.height) < 1 ? before : { width: size.width, height: size.height });
        }
    };
    return <div className="screen-comparative-viewport">
        <EChartsView option={visible} theme={theme} renderer={renderer} label={label} empty={empty} onChart={onChart} interactionKey={interactionKey}
            events={{ ...events, finished: point => { finished(); events?.finished?.(point); } }} />
        {window.active && <div className="screen-comparative-pages" role="group" aria-label="对比数据翻页" data-runtime-control>
            <Button size="sm" variant="ghost" aria-label="上一组对比数据" disabled={!interactive || first === 0} onClick={() => setPosition(Math.max(0, first - window.count))}>上一组</Button>
            <span role="status" aria-live="polite">{first + 1}–{first + window.count} / {window.total}</span>
            <Button size="sm" variant="ghost" aria-label="下一组对比数据" disabled={!interactive || first + window.count >= window.total} onClick={() => setPosition(first + window.count)}>下一组</Button>
        </div>}
    </div>;
}
