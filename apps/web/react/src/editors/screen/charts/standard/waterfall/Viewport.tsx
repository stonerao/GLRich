import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { record } from '@w3d/screen-core';
import { EChartsView } from '../../../runtime/EChartsView';
import { waterfallClickPayload } from './events';

export function WaterfallViewport({ interactive, events, option, theme, renderer, ...props }: Omit<ComponentProps<typeof EChartsView>, 'onChart'> & { interactive: boolean }) {
    const source = JSON.stringify([option.series, option.xAxis, option.yAxis]);
    const [selected, setSelected] = useState<{ seriesIndex: number; dataIndex: number; source: string; renderer: typeof renderer } | null>(null);
    const active = interactive && selected?.source === source && selected.renderer === renderer ? selected : null;
    useEffect(() => setSelected(null), [source, renderer, interactive]);
    const projected = useMemo(() => ({ ...option, series: (Array.isArray(option.series) ? option.series : []).map((value, seriesIndex) => {
        const series = record(value), data = Array.isArray(series.data) ? series.data : [];
        return series.silent ? series : { ...series, selectedMode: data.some(value => waterfallClickPayload({ seriesName: series.name, data: value })) ? 'single' : false,
            selectedMap: Object.fromEntries(data.map((value, dataIndex) => [String(record(value).name ?? dataIndex), active?.seriesIndex === seriesIndex && active.dataIndex === dataIndex])) };
    }) }), [option, active]);
    return <EChartsView {...props} option={projected} theme={theme} renderer={renderer} events={{ ...events, click: point => {
        if (!interactive || !waterfallClickPayload(point)) return;
        const next = { seriesIndex: Number(point.seriesIndex), dataIndex: Number(point.dataIndex), source, renderer };
        setSelected(previous => previous?.source === source && previous.seriesIndex === next.seriesIndex && previous.dataIndex === next.dataIndex ? null : next);
        events?.click?.(point);
    } }} />;
}
