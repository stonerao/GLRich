import { useState, type CSSProperties } from 'react';
import { Button } from '@w3d/ui';

export function MediaPicture({ url, alt, fit, style, message, onRetry }: {
    url: string; alt: string; fit: string; style?: CSSProperties; message?: string; onRetry: () => void;
}) {
    const [failed, setFailed] = useState('');
    return <>
        {url && failed !== url && <img src={url} alt={alt} draggable={false} loading={url.startsWith('blob:') ? 'eager' : 'lazy'} style={{ ...style, objectFit: fit as CSSProperties['objectFit'] }} onError={() => setFailed(url)} />}
        {(message || !url || failed === url) && <div role="status" className="screen-basic-placeholder"><span>{message || (failed === url && url ? '图片加载失败' : '正在读取图片…')}</span>
            {(Boolean(message) || Boolean(url && failed === url)) && <Button size="sm" data-runtime-control onClick={onRetry}>重试图片</Button>}
        </div>}
    </>;
}
