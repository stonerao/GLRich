import { useEffect, useRef, useState } from 'react';
import { Button, Select } from '@w3d/ui';
import { AnalysisFrame } from '../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../types';
import type { MediaState } from '../../runtime/media/types';
import { useVideoWall } from './useWall';
import { wallLayouts, type VideoChannel } from './model';
import { connectionLabels, sourceLabels, type CameraSource } from './source';
import { VideoTile } from './Tile';
import './style.css';

export function VideoWallRenderer(props: ScreenRendererProps) {
    const model = useVideoWall(props), { option, current, tiles, count, interactive, active, connected } = model;
    const root = useRef<HTMLDivElement>(null), restoreFrame = useRef<number | null>(null), [error, setError] = useState(''), [states, setStates] = useState<Record<string, MediaState>>({});
    const channelKeys = JSON.stringify(model.channels.map(channel => channel.key));
    useEffect(() => { const keys = new Set(model.channels.map(channel => channel.key)); setStates(previous => Object.keys(previous).some(key => !keys.has(key)) ? Object.fromEntries(Object.entries(previous).filter(([key]) => keys.has(key))) : previous); }, [channelKeys]);
    useEffect(() => () => { if (restoreFrame.current !== null) cancelAnimationFrame(restoreFrame.current); }, []);
    const restoreZoom = () => {
        const key = model.zoom; model.setZoom(null);
        if (restoreFrame.current !== null) cancelAnimationFrame(restoreFrame.current);
        restoreFrame.current = requestAnimationFrame(() => { restoreFrame.current = null; [...root.current?.querySelectorAll<HTMLElement>('[data-channel-key]') || []].find(item => item.dataset.channelKey === key)?.querySelector<HTMLButtonElement>('[data-zoom]')?.focus(); });
    };
    const fullscreen = async (tile: HTMLElement | null) => { try { if (!tile?.requestFullscreen) throw Error('当前浏览器不支持画面全屏'); await tile.requestFullscreen(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '全屏失败'); } };
    const cameraStatus = (channel: VideoChannel) => { const point = channel.row.camera as unknown as CameraSource; return `${sourceLabels[point.source]} · 通信${connectionLabels[point.connection]} · 监控告警${point.alarms ? point.alarms.length : '未知'} · ${point.updatedAt ? '状态在有效期内' : '状态未接入或已过期'}`; };
    return <div className="screen-video-wall" ref={root} onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented && model.zoom) { event.preventDefault(); event.stopPropagation(); restoreZoom(); } }}>
        <AnalysisFrame option={option} subtitle={option.dataMode === 'sample' ? '模拟画面' : model.stale ? '通道列表已过期' : `${model.channels.length} 个通道`} toolbar={<>
            <Select label="视频布局" value={option.layout} options={wallLayouts.map(item => ({ value: item.value, label: item.label }))} disabled={!interactive} onValueChange={layout => model.change({ layout })} />
            {!active && !model.paused ? <Button size="sm" disabled={!interactive || !model.mediaEnabled} onClick={() => model.setLocalPreview(true)}>启动本地预览</Button> : <Button size="sm" disabled={!interactive || !model.mediaEnabled} onClick={() => model.setPaused(!model.paused)}>{model.paused ? '恢复连接' : '暂停全部'}</Button>}
            {model.zoom && <Button size="sm" onClick={restoreZoom}>返回分屏</Button>}<span>并发上限 {option.maxConcurrent}</span>
        </>} footer={<span role="status">{error || model.selectionMessage || (!model.mediaEnabled ? '当前为只读审核，已暂停视频连接' : !model.eventsEnabled ? '保存的视频 · 业务联动已停用' : current ? '已选：' + current.name : '选择通道可联动同组实体')}</span>}>
            {model.message ? <div className="chart-analysis-state" role="status">{model.message}</div> : <div className="video-wall__grid" style={{ gridTemplateColumns: `repeat(${model.zoom || count === 1 ? 1 : count === 4 ? 2 : 3}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${model.zoom || count === 1 ? 1 : count === 4 ? 2 : 3}, minmax(0, 1fr))` }}>
                {tiles.map(tile => <article key={tile.index} className="video-wall__tile" aria-label={'画面 ' + (tile.index + 1)} data-channel-key={tile.channel?.key} data-selected={tile.channel && tile.channel.key === current?.key || undefined}>
                    <div className="video-wall__channel" data-runtime-control><Select label={'画面 ' + (tile.index + 1) + ' 通道'} value={tile.channel?.key ?? (tile.unavailable ? 'unavailable' : 'none')} disabled={!interactive} options={[
                        { value: 'none', label: '未选择通道' }, ...(tile.unavailable ? [{ value: 'unavailable', label: '通道暂不可用', disabled: true }] : []), ...model.channels.map(item => ({ value: item.key, label: item.name }))
                    ]} onValueChange={key => model.assign(tile.index, key === 'none' ? '' : key)} />
                        {tile.channel && <><Button size="sm" disabled={!interactive} aria-pressed={tile.channel.key === current?.key} aria-label={'选择 ' + tile.channel.name} onClick={() => model.choose(tile.channel!)}>选择</Button>
                            <Button size="sm" data-zoom disabled={!interactive} aria-label={(model.zoom ? '还原 ' : '放大 ') + tile.channel.name} onClick={() => { if (model.zoom) restoreZoom(); else { model.choose(tile.channel!); model.setZoom(tile.channel!.key); } }}>{model.zoom ? '还原' : '放大'}</Button>
                            <Button size="sm" disabled={!interactive || !model.mediaEnabled} aria-label={'全屏 ' + tile.channel.name} onClick={event => { void fullscreen(event.currentTarget.closest('article')); }}>全屏</Button></>}
                    </div>
                    {!tile.channel || tile.channel.problem ? <div className="video-wall__empty" role="status">{tile.channel?.problem || (tile.unavailable ? '等待已分配的通道恢复' : '请选择视频通道')}</div> : <VideoTile key={tile.channel.key} channel={tile.channel} active={connected.has(tile.channel.key)} interactive={interactive && model.mediaEnabled} budget={model.budget} onState={state => { const key = tile.channel!.key; setStates(previous => previous[key]?.status === state.status && previous[key]?.message === state.message && previous[key]?.attempt === state.attempt ? previous : { ...previous, [key]: state }); }} inactiveReason={!active ? model.paused ? '已暂停并释放连接' : !model.mediaEnabled ? '当前为只读审核，已暂停视频连接' : '编辑器中尚未启动预览' : !tile.channel.media.url && tile.channel.media.protocol !== 'simulation' ? '未接入视频源' : '达到并发上限，选择此通道可优先连接'} />}
                    <div className="video-wall__status" role="status">{tile.channel ? connected.has(tile.channel.key) ? states[tile.channel.key]?.message || '等待可见后连接' : '未占用连接' : tile.unavailable ? '已保留槽位' : '空画面'}</div>
                    {Boolean(tile.channel?.row.camera) && <div className="video-wall__status">{cameraStatus(tile.channel!)}</div>}
                </article>)}
            </div>}
        </AnalysisFrame>
    </div>;
}
