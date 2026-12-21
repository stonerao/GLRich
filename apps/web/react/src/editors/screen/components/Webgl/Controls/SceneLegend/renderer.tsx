import type { CSSProperties } from 'react';
import { Button } from '@w3d/ui';
import { formatNumber } from '../../../../charts/analysis/data';
import { insightStyle } from '../../../../charts/analysis/themes';
import type { InsightTheme } from '../../../../charts/analysis/types';
import type { ScreenRendererProps } from '../../../../types';
import type { SceneLegendSource } from '../../../../w3d/controls/legend-model';
import { useSceneLegend } from './useLegend';
import './style.css';

const gradient = (stops: SceneLegendSource['stops']) => `linear-gradient(to right, ${stops.map(stop => `${stop.color} ${stop.stop * 100}%`).join(', ')})`;
export function SceneLegendRenderer(props: ScreenRendererProps) {
    const { option } = props.component, model = useSceneLegend(props), disabled = model.busy || !model.interactive;
    return <section className="screen-legend" style={insightStyle(option.themePreset as InsightTheme, String(option.density)) as CSSProperties} aria-label={String(option.heading)} data-runtime-control={model.interactive || undefined}>
        <header><h3>{String(option.heading)}</h3><Button size="sm" disabled={model.busy} onClick={() => { void model.refresh(); }}>刷新图例</Button></header>
        {model.message && <p role="status">{model.message}</p>}
        {model.legends === null ? <div className="screen-legend__state">等待图例来源就绪</div> : !model.legends.length ? <div className="screen-legend__state">当前来源尚无可读取的图例</div> : <div className="screen-legend__body">{model.legends.map(source => <section className="screen-legend__group" key={source.ref} aria-label={source.name}>
            <div className="screen-legend__heading"><strong>{source.name}</strong>{(!source.entries.length || source.entries.some(entry => entry.filter !== 'layer')) && <Button size="sm" disabled={disabled || source.controllable === false} aria-pressed={source.visible} onClick={() => { void model.execute({ type: 'visibility', ref: source.ref, visible: !source.visible }); }}>{source.visible ? '隐藏图层' : '显示图层'}</Button>}</div>
            {source.kind === 'categories' ? <>{source.entries.map(entry => <Button className="screen-legend__entry" key={entry.ref} aria-pressed={entry.visible} disabled={disabled || source.controllable === false} onClick={() => { void model.execute(entry.filter === 'layer' ? { type: 'visibility', ref: source.ref, visible: !entry.visible } : { type: 'legend', ref: source.ref, categoryRef: entry.ref, visible: !entry.visible }); }}>
                <span className="screen-legend__swatch" style={entry.color ? { background: entry.color } : undefined} aria-hidden="true">{entry.color ? '' : '◉'}</span><span>{entry.name}</span><span>{entry.count === null ? '—' : entry.count} · {entry.visible ? '显示' : '隐藏'}</span>
            </Button>)}{!source.entries.length ? <p>暂无已加载的类别或实例</p> : source.entries.some(entry => !entry.color) && <p>◉ 原始图像、多种颜色或无单一色值</p>}</> : source.stops.length ? <><div className="screen-legend__ramp" style={{ background: gradient(source.stops) }} /><div className="screen-legend__values"><span>{formatNumber(source.stops[0].value)}</span><span>{formatNumber(source.stops[source.stops.length - 1].value)}</span></div><p>量程与色带取自当前热力渲染</p></> : <p>暂无已渲染热力数据</p>}
        </section>)}</div>}
    </section>;
}
