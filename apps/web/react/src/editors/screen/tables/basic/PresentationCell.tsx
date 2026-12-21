import { useState } from 'react';
import { Badge, Button } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { useAssetUrl } from '../../../../api/assets/provider';
import { resourceHref } from '../../monitor/entity-model';
import { tableText } from '../model';
import { formatBasicPresentation } from './presentation';
import { ResourceLink } from './ResourceLink';

const tones = ['neutral', 'success', 'warning', 'danger', 'accent'] as const;

function TableCellImage({ href, label }: { href: string; label: string }) {
    const { url, error } = useAssetUrl(href), [failedUrl, setFailedUrl] = useState('');
    if (error || (url && url === failedUrl)) return <span title={error || label}>图片不可用</span>;
    return url ? <img className="screen-table-basic-cell-image" src={url} alt={label} loading="lazy" decoding="async" onError={() => setFailedUrl(url)} /> : <span>正在加载图片…</span>;
}

export function PresentationCell({ value, presentation, interactive, activate, fallbackText }: { value: unknown; presentation: DataRecord; interactive: boolean; activate?: () => void; fallbackText?: string }) {
    const text = formatBasicPresentation(value, presentation, fallbackText ?? tableText(value));
    if (presentation.kind === 'action') return <Button size="sm" data-runtime-control disabled={!interactive || !activate} onClick={event => { event.stopPropagation(); activate?.(); }}>{String(presentation.label || text || '操作')}</Button>;
    if (presentation.kind === 'badge') {
        const tone = tones.find(item => item === presentation.tone) || 'neutral';
        return <Badge tone={tone}>{text}</Badge>;
    }
    if (presentation.kind === 'image' || presentation.kind === 'resource') {
        const href = resourceHref(value, window.location.href);
        if (!href) return <>{value == null || value === '' ? '—' : '资源地址不可用'}</>;
        if (presentation.kind === 'image') return <TableCellImage key={href} href={href} label={text} />;
        return <span data-runtime-control onClick={event => event.stopPropagation()}><ResourceLink href={href} interactive={interactive}>{text}</ResourceLink></span>;
    }
    return <>{text}</>;
}
