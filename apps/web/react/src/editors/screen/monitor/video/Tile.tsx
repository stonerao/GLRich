import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Button, Spinner } from '@w3d/ui';
import { useAssetRetryUrl, useAssetUrl, usePageAssetScope } from '../../../../api/assets/provider';
import type { MediaBudget } from '../../runtime/media/budget';
import type { MediaState } from '../../runtime/media/types';
import type { VideoChannel } from './model';

const Player = lazy(() => import('../../runtime/media/Player'));
export function VideoTile({ channel, active, inactiveReason, interactive, budget, onState, renewSource }: { channel: VideoChannel; active: boolean; inactiveReason: string; interactive: boolean; budget: MediaBudget; onState: (state: MediaState) => void; renewSource?: (signal: AbortSignal) => Promise<string> }) {
    const [revision, retry] = useState(0), source = useAssetUrl(active ? channel.media.url : '', 'access', revision), managedRefresh = useAssetRetryUrl(channel.media.url), poster = useAssetUrl(channel.media.poster);
    const scope = usePageAssetScope();
    const renew = useCallback(async (signal: AbortSignal) => {
        if (!renewSource) throw Error('未配置视频地址续签');
        const url = await renewSource(signal); signal.throwIfAborted();
        if (!scope) throw Error('资源访问作用域已失效');
        if (!scope.resolver.isManaged(url)) return url;
        const child = scope.resolver.fork(), abort = () => child.dispose();
        signal.addEventListener('abort', abort, { once: true });
        try { signal.throwIfAborted(); return await child.resolve(url, { force: true }); }
        finally { signal.removeEventListener('abort', abort); child.dispose(); }
    }, [renewSource, scope]);
    const refreshSource = renewSource ? renew : managedRefresh;
    const options = useMemo(() => ({ ...channel.media, url: source.url, poster: poster.url, controls: interactive && channel.media.controls }), [channel.media, source.url, poster.url, interactive]);
    const ready = channel.media.protocol === 'simulation' || Boolean(source.url);
    return <div className="video-wall__screen"><Suspense fallback={<Spinner label="加载播放器" />}>
        <Player options={options} active={active && ready} budget={budget} channelKey={channel.key} refreshSource={refreshSource} inactiveReason={!active ? inactiveReason : source.error || '正在读取视频资源…'} onState={onState} />
    </Suspense>{source.error && <div className="screen-media-state" role="alert"><span>{source.error}</span><Button size="sm" data-runtime-control onClick={() => retry(value => value + 1)}>重试</Button></div>}{poster.error && <span className="video-wall__status" role="status">封面不可用：{poster.error}</span>}</div>;
}
