import { useEffect, useState, type CSSProperties } from 'react';
import { Button, RangeField, Select } from '@w3d/ui';
import { insightStyle } from '../../../../../charts/analysis/themes';
import { elapsed } from '../../../../../industrial/controls/model';
import type { ScreenRendererProps } from '../../../../../types';
import { useIndustrialTime } from './useTime';

export function industrialDisplayTime(seconds: number, origin: string, operations: boolean) {
    const match = operations && /^(\d{2}):(\d{2}):(\d{2})$/.exec(origin);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3]) > 59) return elapsed(seconds);
    const total = (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Math.floor(seconds)) % 86400;
    return [Math.floor(total / 3600), Math.floor(total % 3600 / 60), total % 60].map(value => String(value).padStart(2, '0')).join(':');
}
export function IndustrialTimeView(props: ScreenRendererProps) {
    const model = useIndustrialTime(props), { option, controls, clock, domain, production, sources, busy } = model, cockpit = option.presentation === 'alumina-cockpit';
    const canSeek = Boolean(domain && model.allowed(domain + '.seek') && (domain !== 'production' || production?.status.active)), canPlay = Boolean(domain && model.allowed(domain + (clock?.playing ? '.pause' : '.play')) && (domain !== 'production' || production?.status.active));
    const dragScope = JSON.stringify([props.component.id, option.sceneRef, option.productionRef, domain, controls?.sessionId, clock?.durationSeconds]);
    const [drag, setDrag] = useState<{ scope: string; value: number } | null>(null);
    useEffect(() => { if (!canSeek) setDrag(null); }, [canSeek]);
    useEffect(() => setDrag(null), [dragScope]);
    const toggle = () => { if (canPlay && clock) { if (domain === 'production') void model.productionCommand({ action: clock.playing ? 'pause' : 'play' }); else { const action = controls?.actions[clock.playing ? 'operations.pause' : 'operations.play']; if (action) void model.operation(action.command); } } };
    const seek = (seconds: number) => { if (canSeek) { if (domain === 'production') void model.productionCommand({ action: 'seek', seconds }); else void model.operation({ type: 'operations.seek', seconds }); } };
    const restart = () => { const action = controls?.actions['operations.restart']; if (action) void model.operation(action.command); };
    const slider = clock && <RangeField key={dragScope + ':' + canSeek} aria-label="工业时间位置" min={0} max={clock.durationSeconds} step={1} value={canSeek && drag?.scope === dragScope ? drag.value : clock.seconds} disabled={!canSeek} onValueChange={value => setDrag({ scope: dragScope, value })} onValueCommit={value => { setDrag(null); seek(value); }} onPointerCancel={() => setDrag(null)} />;
    const rates = controls && <Select label={cockpit ? '演示播放速度' : '工业时间播放倍速'} value={String(controls.operations.rate)} disabled={!model.active || busy || !model.ready} options={controls.rates.map(item => ({ value: String(item.value), label: item.value + '×', disabled: !item.enabled }))} onValueChange={value => { const rate = controls.rates.find(item => String(item.value) === value); if (rate?.enabled) void model.operation(rate.command); }} />;
    return <section className={'screen-time' + (cockpit ? ' screen-time--cockpit' : '')} style={insightStyle(option.themePreset, option.density) as CSSProperties} aria-label={option.heading} data-runtime-control={model.active || undefined}>
        {!cockpit && <header><h3>{option.heading}</h3><Button size="sm" disabled={busy || option.dataMode !== 'bound'} onClick={() => { void model.refresh(); }}>刷新状态</Button></header>}
        {model.message && <p role="status">{model.message}</p>}{model.error && <p role="alert">{model.error}</p>}
        {option.dataMode === 'sample' && !cockpit ? <div className="screen-time__clock"><strong>运行演示 · 07:30 / 15:00</strong><span>1× · 示例静态状态</span><p>生产讲解为独立的 02:00 时间域，退出后恢复进入前的运行位置与播放状态。</p></div> : controls && clock ? cockpit ? <div className="screen-time__timeline">
            <Button size="sm" disabled={!canPlay} aria-label={clock.playing ? '暂停演示' : '播放演示'} onClick={toggle}>{clock.playing ? '暂停' : '播放'}</Button><span>{industrialDisplayTime(clock.seconds, option.timeOrigin || '', domain === 'operations')}</span>{slider}<span>{industrialDisplayTime(clock.durationSeconds, option.timeOrigin || '', domain === 'operations')}</span>
            {domain === 'operations' ? <>{rates}<Button size="sm" disabled={!model.allowed('operations.restart')} onClick={restart}>重新演示</Button></> : <Button size="sm" disabled={!model.allowed('production.exit') || !production?.status.active} onClick={() => { void model.productionCommand({ action: 'exit' }); }}>退出讲解</Button>}<span>{clock.replay ? '回放只读' : domain === 'production' ? '生产讲解' : '运行演示'}</span>
        </div> : <div className="screen-time__body">
            <div className="screen-time__clock"><span>{domain === 'production' ? '生产讲解' : '运行演示'}{domain === 'operations' && clock.replay ? ' · 回放只读' : ''}</span><strong>{elapsed(clock.seconds)} / {elapsed(clock.durationSeconds)}</strong></div>{slider}
            <div className="screen-time__actions"><Button size="sm" disabled={!canPlay} onClick={toggle}>{clock.playing ? '暂停' : '播放'}</Button>{domain === 'operations' ? <Button size="sm" disabled={!model.allowed('operations.restart')} onClick={restart}>重新演示</Button> : <Button size="sm" disabled={!model.allowed('production.exit') || !production?.status.active} onClick={() => { void model.productionCommand({ action: 'exit' }); }}>退出讲解并恢复运行</Button>}</div>
            {domain === 'operations' && <><label>播放倍速{rates}</label><label>运行情景<Select label="工业时间运行情景" value={controls.operationsScenario} disabled={!model.active || busy || !model.ready || clock.replay} options={controls.scenarios.map(item => ({ value: item.value, label: item.value === 'normal' ? '正常运行' : '异常演示', disabled: !item.enabled }))} onValueChange={value => { const scenario = controls.scenarios.find(item => item.value === value); if (scenario?.enabled) void model.operation(scenario.command); }} /></label><p>拖动进入运行回放，巡视命令与正式运行任务只读；“重新演示”开始新的演示轮次。</p></>}
            <label>生产实例<Select label="工业时间生产实例" value={option.productionRef ? JSON.stringify(option.productionRef) : 'auto'} disabled={!model.active || busy} options={[{ value: 'auto', label: '唯一实例时自动绑定' }, ...sources.map(source => ({ value: JSON.stringify(source.featureRef), label: source.name + (source.status.active ? ' · 当前讲解' : '') })), ...(option.productionRef && !sources.some(source => source.featureRef === option.productionRef) ? [{ value: JSON.stringify(option.productionRef), label: '当前引用：' + option.productionRef }] : [])]} onValueChange={value => model.select(value === 'auto' ? '' : JSON.parse(value))} /></label>
            {domain !== 'production' && <Button size="sm" disabled={!model.allowed('production.enter') || !production?.status.ready} onClick={() => { void model.productionCommand({ action: 'enter' }); }}>进入生产讲解</Button>}
            {!production ? <p>{sources.length > 1 ? '存在多个生产实例，请明确选择。' : '尚未接入 ProductionFlow，运行控制仍可使用。'}</p> : (production.status.error || production.status.waitingReason) && <p>{production.status.error || production.status.waitingReason}</p>}
            {domain === 'production' && <p>运行演示已挂起；讲解时间来自生产实例，退出恢复进入前的运行状态。</p>}
        </div> : cockpit && <p role="status">等待当前会话时间</p>}
    </section>;
}
