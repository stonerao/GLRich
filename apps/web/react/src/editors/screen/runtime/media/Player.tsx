import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import { createMediaPlayback } from './playback';
import type { MediaBudget } from './budget';
import type { MediaOptions, MediaState } from './types';

export default function MediaPlayer({ options, active = true, inactiveReason = '已暂停视频连接', budget, channelKey = '', onState, refreshSource }: {
    options: MediaOptions; active?: boolean; inactiveReason?: string; budget?: MediaBudget; channelKey?: string;
    onState?: (state: MediaState) => void; refreshSource?: (signal: AbortSignal) => Promise<string>;
}) {
    const root = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null);
    const [playback, setPlayback] = useState<ReturnType<typeof createMediaPlayback> | null>(null);
    const [visible, setVisible] = useState(false), [pageVisible, setPageVisible] = useState(!document.hidden);
    const [state, setState] = useState<MediaState>({ status: 'idle', message: '尚未连接', attempt: 0 });
    const current = useRef(options); current.current = options;
    const callback = useRef(onState); callback.current = onState;
    const refresh = useRef(refreshSource); refresh.current = refreshSource;
    const lastLoad = useRef<{ playback: typeof playback; url: string } | null>(null);
    const enabled = active && visible && pageVisible;
    const source = useMemo(() => JSON.stringify(options.protocol === 'simulation' ? ['simulation', options.simulation?.ref, options.simulation?.preset ?? 'generic'] : [
        options.url, options.protocol, options.live, options.withCredentials, options.authMode, options.authToken, options.username, options.password,
        options.customHeaders, options.autoReconnect, options.reconnectInterval, options.reconnectMaxCount, options.connectTimeout
    ]), [options]);
    useEffect(() => {
        const next = createMediaPlayback(video.current!, value => { setState(value); callback.current?.(value); }, canvas.current!, () => refresh.current); setPlayback(next);
        const observer = new IntersectionObserver(entries => setVisible(entries[0]?.isIntersecting ?? false)); observer.observe(root.current!);
        const visibility = () => setPageVisible(!document.hidden); document.addEventListener('visibilitychange', visibility);
        return () => { observer.disconnect(); document.removeEventListener('visibilitychange', visibility); next.dispose(); };
    }, []);
    useEffect(() => {
        if (!playback) return;
        if (!enabled) { playback.stop(); return; }
        const release = budget?.acquire(channelKey, () => playback.stop());
        if (budget && !release) { playback.stop(); return; }
        const renew = lastLoad.current?.playback === playback && lastLoad.current.url === current.current.url && Boolean(refresh.current);
        lastLoad.current = { playback, url: current.current.url };
        playback.load({ ...current.current }, renew);
        return () => release?.();
    }, [playback, enabled, source, budget, channelKey]);
    useEffect(() => { playback?.updateSimulation(options.simulation); }, [playback, options.simulation]);
    useEffect(() => { playback?.updatePresentation({ muted: options.muted, loop: options.loop }); }, [playback, options.muted, options.loop]);
    const previousAutoplay = useRef<{ playback: typeof playback; value: boolean } | null>(null);
    useEffect(() => {
        const previous = previousAutoplay.current; previousAutoplay.current = { playback, value: options.autoplay };
        if (enabled && previous?.playback === playback && previous.value !== options.autoplay) { if (options.autoplay) void playback?.play(); else playback?.pause(); }
    }, [playback, enabled, options.autoplay]);
    return <div className="screen-media-player" ref={root} data-state={state.status}>
        <video ref={video} hidden={options.protocol === 'simulation'} preload="auto" playsInline muted={options.muted} loop={options.loop} controls={options.controls} poster={options.poster || undefined} style={{ objectFit: options.fit }} />
        <canvas ref={canvas} hidden={options.protocol !== 'simulation'} role="img" aria-label={(options.simulation?.label || '模拟通道') + '：模拟画面，非真实监控视频'} style={{ objectFit: options.fit }} />
        {options.protocol === 'simulation' && <span className="screen-media-simulation">模拟画面</span>}
        {(!enabled || state.status !== 'playing') && <div className="screen-media-state" role="status"><span>{!active ? inactiveReason : !visible ? '画面不可见，已释放连接' : !pageVisible ? '页面隐藏，已释放连接' : state.message}</span>
            {enabled && ['paused', 'blocked', 'ended'].includes(state.status) && <Button data-runtime-control onClick={() => { void playback?.play(); }}>播放</Button>}
            {enabled && state.status === 'error' && (options.url || options.simulation?.ref) && <Button data-runtime-control onClick={() => playback?.retry()}>重试</Button>}
        </div>}
        {enabled && state.status === 'playing' && (!options.controls || options.protocol === 'simulation') && <Button data-runtime-control className="screen-media-pause" aria-label="暂停视频" onClick={() => playback?.pause()}>暂停</Button>}
    </div>;
}
