import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent } from '@w3d/ui';
import { Film } from 'lucide-react';
import { useAssetUrl } from '../../api/assets/provider';
import type { MediaRecord } from '../../api/media';

export function MediaThumbnail({
    resource,
    preview = false
}: {
    resource: MediaRecord;
    preview?: boolean;
}) {
    const file = useAssetUrl(
            preview ? resource.url : resource.thumbnailUrl || (resource.resourceType === 'IMAGE' ? resource.url : ''),
            resource.resourceType === 'VIDEO' && preview ? 'access' : 'object'
        ),
        poster = useAssetUrl(preview ? resource.thumbnailUrl || '' : '');
    const video = useRef<HTMLVideoElement>(null),
        [failedUrl, setFailedUrl] = useState('');
    useEffect(() => {
        const element = video.current;
        return () => {
            if (element) {
                element.pause();
                element.removeAttribute('src');
                element.load();
            }
        };
    }, [file.url]);
    if (!preview && resource.resourceType === 'VIDEO' && !resource.thumbnailUrl) return <Film size={30} aria-hidden />;
    if (file.error)
        return (
            <span role="status" className="media-file-error">
                {file.error}
            </span>
        );
    if (file.url && failedUrl === file.url)
        return (
            <span role="status" className="media-file-error">
                资源无法预览，请检查文件格式
            </span>
        );
    if (!file.url) return <span role="status">正在读取资源…</span>;
    return resource.resourceType === 'VIDEO' && preview ? (
        <video
            ref={video}
            key={file.url}
            src={file.url}
            poster={poster.url || undefined}
            preload="metadata"
            controls={preview}
            autoPlay={preview}
            playsInline
            aria-label={resource.resourceName}
            onError={() => setFailedUrl(file.url)}
        />
    ) : (
        <img src={file.url} alt={resource.resourceName} onError={() => setFailedUrl(file.url)} />
    );
}
export function MediaPreview({ resource, close }: { resource: MediaRecord; close: () => void }) {
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close();
            }}
        >
            <DialogContent
                title={resource.resourceName || '资源预览'}
                className="screen-media-preview"
            >
                <MediaThumbnail resource={resource} preview />
            </DialogContent>
        </Dialog>
    );
}
