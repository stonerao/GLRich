import type { CSSProperties } from 'react';
import { Button, Input, Select } from '@w3d/ui';
import { insightStyle } from '../../../../../charts/analysis/themes';
import type { ScreenRendererProps } from '../../../../../types';
import { useHistory } from './useHistory';

export function HistoryTimeView(props: ScreenRendererProps) {
    const model = useHistory(props), { option, state, active, frames, range, frame, inputError, binding } = model;
    const format = (at: number) => { try { return new Intl.DateTimeFormat('zh-CN', { timeZone: option.timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at); } catch { return new Date(at).toISOString(); } };
    const visible = frames.filter(item => range && item.at >= range[0] && item.at <= range[1]), index = Math.max(0, visible.findIndex(item => item.at === frame?.at));
    return <section className="screen-time" style={insightStyle(option.themePreset, option.density) as CSSProperties} aria-label={option.heading} data-runtime-control={active || undefined}>
        <header><h3>{option.heading}</h3><span>{option.dataMode === 'sample' ? '示例 · 不控制场景' : state.mode === 'live' ? '实时' : '历史'}</span></header>
        {inputError ? <div className="screen-time__state" role="status"><span>{inputError}</span>{state.mode === 'history' && <Button size="sm" disabled={!active} onClick={model.live}>返回实时</Button>}</div> : <>
            <div className="screen-time__clock"><strong>{state.cursor === null ? '实时数据' : format(state.cursor)}</strong><span>{option.timeZone} · {frames.length} 个完整快照</span></div>
            <div className="screen-time__body"><div className="screen-time__range">{(['start', 'end'] as const).map((edge, current) => <label key={edge}><span>{current ? '结束' : '开始'}</span><Select label={'历史范围' + (current ? '结束' : '开始')} value={range ? String(range[current]) : 'empty'} disabled={!active} options={frames.map(item => ({ value: String(item.at), label: format(item.at) }))} onValueChange={value => { if (range) model.setRange(current ? range[0] : Number(value), current ? Number(value) : range[1]); }} /></label>)}</div>
                <Input type="range" min={0} max={Math.max(0, visible.length - 1)} value={index} disabled={!active || !visible.length} aria-label="历史时间游标" aria-valuetext={state.cursor === null ? '实时' : format(state.cursor)} onChange={event => { const next = visible[Number(event.currentTarget.value)]; if (next) model.seek(next.at); }} onKeyDown={event => { if (event.key === 'Home' || event.key === 'End') { event.preventDefault(); const next = visible[event.key === 'Home' ? 0 : visible.length - 1]; if (next) model.seek(next.at); } }} />
                <div className="screen-time__actions"><Button size="sm" disabled={!active} aria-pressed={model.playing} onClick={model.toggle}>{model.playing ? '暂停' : '播放历史'}</Button><Button size="sm" disabled={!active} onClick={model.live}>返回实时</Button><Select label="历史播放速度" value={String(state.speed)} disabled={!active} options={[0.5, 1, 2, 4].map(value => ({ value: String(value), label: value + '×' }))} onValueChange={value => model.speed(Number(value))} /><span>1× 每秒一帧</span></div>
                <p>{option.dataMode === 'sample' ? '示例只演示时间和图表联动，不向实际场景写入示例位置。' : binding.busy ? '正在同步场景…' : binding.appliedAt !== null ? '场景快照：' + format(binding.appliedAt) : '场景未应用历史快照'}</p>
                {frame && <p>{frame.entities.length} 个实体 · 两帧间保持前一快照，不推算轨迹</p>}
            </div>
        </>}
        <footer role="status">{model.error}{model.stale && <span>历史数据源更新已超时</span>}</footer>
    </section>;
}
