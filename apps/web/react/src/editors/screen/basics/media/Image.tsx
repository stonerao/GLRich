import { useRef, useState, type CSSProperties } from 'react';
import { componentText, record } from '@w3d/screen-core';
import { useAssetUrl } from '../../../../api/assets/provider';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import type { ScreenRendererProps } from '../../types';
import { image } from './defaults';
import { mediaSourceReady } from './data';
import { MediaPicture } from './Picture';
import '../styles.css';
export { IframeRenderer } from './Iframe';

export function ImageRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const option = { ...image, ...component.option }, available = mediaSourceReady(dataState);
    const source = available ? componentText(component, 'url') : '', [revision, retry] = useState(0), { url, error } = useAssetUrl(source, 'object', revision);
    const host = useRef<HTMLDivElement>(null), visibility = useDepthVisibility(host), events = useComponentEvent(component);
    const animation = { ...image.animation, ...record(option.animation) }, type = String(animation.type || 'none');
    const blink = { ...image.animation.blink, ...record(animation.blink) }, bounce = { ...image.animation.bounce, ...record(animation.bounce) }, rotate = { ...image.animation.rotate, ...record(animation.rotate) };
    const active = available && !editing && events.enabled && visibility.visible && !visibility.reducedMotion;
    let style: CSSProperties = { animationPlayState: active ? 'running' : 'paused' };
    if (type === 'blink' && Number(blink.speed) > 0) style = { ...style, animationName: 'screen-image-blink', animationDuration: `${Number(blink.speed)}ms`, animationTimingFunction: 'ease-in-out', animationIterationCount: 'infinite' };
    if (type === 'bounce' && Number(bounce.duration) > 0) style = { ...style, animationName: bounce.direction === 'horizontal' ? 'screen-image-bounce-x' : 'screen-image-bounce-y', animationDuration: `${Number(bounce.duration)}s`, animationTimingFunction: 'ease-in-out', animationDirection: 'alternate', animationIterationCount: bounce.loop === false ? 1 : 'infinite',
        '--bounce-start': `${Number(bounce.startPosition)}px`, '--bounce-end': `${Number(bounce.endPosition)}px` } as CSSProperties;
    if (type === 'rotate' && Number(rotate.duration) > 0) style = { ...style, animationName: rotate.direction === 'counterclockwise' ? 'screen-image-rotate-ccw' : 'screen-image-rotate-cw', animationDuration: `${Number(rotate.duration)}s`, animationTimingFunction: 'linear', animationIterationCount: rotate.loop === false ? 1 : 'infinite', '--image-tilt': `${Number(rotate.tiltAngle)}deg` } as CSSProperties;
    return <div ref={host} className="screen-image" data-image-animation={type} style={{ borderRadius: Number(option.borderRadius) }}>
        {source ? <MediaPicture key={url + ':' + revision} url={url} alt={String(component.option.alt || component.chartConfig?.title || '图片')} fit={String(option.fit)} style={style} message={error} onRetry={() => retry(value => value + 1)} /> :
            <div role="status" className="screen-basic-placeholder">{dataState?.error ? '图片来源不可用：' + dataState.error : dataState?.loading ? '正在加载图片数据…' : '请选择图片'}</div>}
    </div>;
}
