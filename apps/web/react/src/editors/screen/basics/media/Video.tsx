import { lazy, Suspense, useMemo, useState } from 'react';
import { componentText, type DataRecord } from '@w3d/screen-core';
import { Button, Spinner } from '@w3d/ui';
import { useAssetRetryUrl, useAssetUrl } from '../../../../api/assets/provider';
import { useComponentEvent, usePageControlContext } from '../../data/provider';
import { standaloneExportPayload } from '../../../../runtime/export-payload';
import { mediaDefaults, type MediaOptions } from '../../runtime/media/types';
import type { ScreenRendererProps } from '../../types';
import { flv as flvDefaults, videoOptions } from './defaults';
import { mediaSourceReady } from './data';

const MediaPlayer = lazy(() => import('../../runtime/media/Player'));
export function VideoRenderer({ component, editing = false, interacting = false, dataState }: ScreenRendererProps) {
    const flv = (component.key || component.chartConfig?.key) === 'FlvPlayer', option = useMemo<DataRecord>(() => ({ ...(flv ? flvDefaults : videoOptions), ...component.option }), [component.option, flv]);
    const available = mediaSourceReady(dataState), source = available ? componentText(component, 'url') : '', events = useComponentEvent(component);
    const [localPreview, setLocalPreview] = useState(false), [revision, retry] = useState(0);
    const { url, error } = useAssetUrl(source, 'access', revision), refreshSource = useAssetRetryUrl(source), poster = useAssetUrl(String(option.poster || ''));
    const protocol = flv ? 'flv' : option.videoType === 'hls' || /\.m3u8(?:[?#]|$)/i.test(source) ? 'hls' : 'file';
    const savedDataMode = usePageControlContext()?.savedDataMode;
    const bundledFile = savedDataMode && protocol === 'file' && source.startsWith('./resources/') &&
        standaloneExportPayload() && new URL(source, document.baseURI).href.startsWith(new URL('./resources/', document.baseURI).href);
    const playbackAllowed = events.enabled || Boolean(bundledFile);
    const active = available && playbackAllowed && (!flv || !editing || option.editorAutoPlay === true || localPreview);
    const options = useMemo<MediaOptions>(() => ({ ...mediaDefaults, ...option as Partial<MediaOptions>, url, poster: poster.url,
        protocol,
        live: flv ? option.live !== false : option.videoType === 'hls', controls: playbackAllowed && (!editing || interacting) && option.controls === true,
        customHeaders: Array.isArray(option.customHeaders) ? (option.customHeaders as DataRecord[]).map(item => ({ key: String(item.key || ''), value: String(item.value || '') })) : [], fit: String(option.fit || 'contain') as MediaOptions['fit']
    }), [option, url, poster.url, protocol, flv, editing, interacting, playbackAllowed]);
    return <div className="screen-video" style={{ borderRadius: Number(option.borderRadius || 0) }}><Suspense fallback={<div className="screen-basic-placeholder"><Spinner label="加载播放器" /></div>}>
        <MediaPlayer options={options} active={active && (!source || Boolean(url))} refreshSource={refreshSource} inactiveReason={dataState?.error ? '视频来源不可用：' + dataState.error : dataState?.loading ? '正在加载视频数据…' : error || (!playbackAllowed ? '当前为只读审核，已暂停视频连接' : !active ? '编辑器中已暂停实时流' : '正在读取视频资源…')} />
    </Suspense>{error && <div className="screen-media-state" role="alert"><span>{error}</span><Button data-runtime-control onClick={() => retry(value => value + 1)}>重试</Button></div>}
        {flv && !active && available && events.enabled && <Button data-runtime-control disabled={!source} className="screen-media-start" onClick={() => setLocalPreview(true)}>启动预览</Button>}
        {poster.error && <span className="screen-basic-warning" role="status">视频封面不可用：{poster.error}</span>}
    </div>;
}
