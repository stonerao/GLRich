import { useEffect, useRef, useState } from 'react';
import { Button } from '@w3d/ui';
import type { Config } from '../../core/index.js';
import { videoFormat } from './data.js';

export function CameraPlayback({ url, format, video }: { url: string; format: string; video: Config }) {
    const element = useRef<HTMLVideoElement>(null), [error, setError] = useState(''), [retry, setRetry] = useState(0);
    const configured = format.toLowerCase(), protocol = (!configured || ['hls', 'm3u8'].includes(configured)) ? videoFormat(url) || 'hls' : configured;
    const autoplay = video.autoplay !== false;
    useEffect(() => {
        const target = element.current; if (!target) return;
        let active = true, destroy = () => {};
        setError('');
        const fail = () => { if (active) setError(target.error?.message || '视频加载失败，请检查地址和网络'); }, playing = () => { if (active) setError(''); };
        target.addEventListener('error', fail); target.addEventListener('playing', playing);
        const play = async () => { if (autoplay && active) { try { await target.play(); } catch { if (active) setError('浏览器暂未允许自动播放，请使用视频播放按钮'); } } };
        const setup = async () => {
            if (!url) { setError('尚未配置视频地址'); return; }
            if (['rtsp', 'rtmp', 'webrtc'].includes(protocol)) throw new Error(protocol.toUpperCase() + ' 需要流媒体网关或专用信令，浏览器不能直接播放');
            if (protocol === 'flv' || protocol === 'ws-flv') {
                const module = await import('flv.js'); if (!active) return;
                const flv = module.default as unknown as typeof import('flv.js').default;
                if (!flv.isSupported()) throw new Error('当前浏览器不支持 FLV 播放');
                const player = flv.createPlayer({ type: 'flv', url }); destroy = () => { player.unload(); player.detachMediaElement(); player.destroy(); };
                player.on(flv.Events.ERROR, () => { if (active) setError('FLV 视频加载失败'); }); player.attachMediaElement(target); player.load(); await play();
            } else if (protocol === 'hls' && !target.canPlayType('application/vnd.apple.mpegurl')) {
                const { default: Hls } = await import('hls.js'); if (!active) return;
                if (!Hls.isSupported()) throw new Error('当前浏览器不支持 HLS 播放');
                const player = new Hls(); destroy = () => player.destroy();
                player.on(Hls.Events.ERROR, (_, data) => { if (active && data.fatal) setError(data.details || 'HLS 视频加载失败'); });
                player.on(Hls.Events.MANIFEST_PARSED, () => { void play(); }); player.loadSource(url); player.attachMedia(target);
            } else { target.src = url; target.load(); await play(); }
        };
        void setup().catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '视频播放失败'); });
        return () => { active = false; target.removeEventListener('error', fail); target.removeEventListener('playing', playing); destroy(); target.pause(); target.removeAttribute('src'); target.load(); };
    }, [url, protocol, autoplay, retry]);
    return <div className="w3dr-camera-playback">{error && <div role="status" className="w3dr-camera-video-error">{error}<Button size="sm" onClick={() => setRetry(value => value + 1)}>重试视频</Button></div>}<video ref={element} aria-label={String(video.title || '摄像头视频')} controls={video.controls !== false} muted={video.muted === true} loop={video.loop === true} poster={String(video.poster || '') || undefined} playsInline /></div>;
}
