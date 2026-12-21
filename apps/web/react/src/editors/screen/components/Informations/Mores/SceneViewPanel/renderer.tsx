import type { CSSProperties } from 'react';
import { Button, Select } from '@w3d/ui';
import { insightStyle } from '../../../../charts/analysis/themes';
import type { ScreenRendererProps } from '../../../../types';
import { useSceneFeed } from './useFeed';
import './style.css';

export function SceneViewPanelRenderer(props: ScreenRendererProps) {
    const { option, state, viewport, active, choose, refresh, message } = useSceneFeed(props), { status, sources, selected } = state;
    const missing = Boolean(option.viewRef && !sources.some(source => source.viewRef === option.viewRef));
    return <section className="screen-scene-feed" style={insightStyle(option.themePreset, option.density) as CSSProperties} aria-label={option.heading} data-runtime-control={active || undefined}>
        <header className="screen-scene-feed__chrome"><h3>{option.heading}</h3><Button size="sm" variant="ghost" disabled={!active || option.dataMode !== 'bound'} onClick={refresh}>刷新</Button></header>
        {option.showSourcePicker && Boolean(sources.length || missing) && <div className="screen-scene-feed__chrome screen-scene-feed__picker"><span>画面来源</span><Select label="三维画面来源" disabled={!active || option.dataMode !== 'bound'} value={option.viewRef ? JSON.stringify(option.viewRef) : 'auto'} options={[{ value: 'auto', label: sources.length === 1 ? '使用唯一来源' : '请选择' }, ...sources.map(source => ({ value: JSON.stringify(source.viewRef), label: source.label })), ...(missing ? [{ value: JSON.stringify(option.viewRef), label: '当前引用：' + option.viewRef }] : [])]} onValueChange={value => choose(value === 'auto' ? '' : JSON.parse(value))} /></div>}
        <div ref={viewport} className="screen-scene-feed__viewport" aria-label="三维实时画面">
            {!status?.hasFrame ? <div className="screen-scene-feed__placeholder" role="status">{message}</div> : message && <span className="screen-scene-feed__overlay" role="status">{message}</span>}
        </div>
        {option.showStatus && <footer className="screen-scene-feed__chrome"><span>{status?.subjectId ?? (selected || '未连接')}</span>{status?.hasFrame && <span>采样 {status.sampleTime ?? '—'}</span>}<span>480 × 300 · 最高 10 FPS</span></footer>}
    </section>;
}
