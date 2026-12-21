import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { usePageAssetScope } from '../../../../api/assets/provider';
import { LayoutImage } from '../../layout/support';
import { resourceHref } from '../../monitor/entity-model';
import type { CardSlotConfig } from './types';

function download(document: Document, href: string, target: string, filename = '') {
    const link = document.createElement('a');
    link.href = href; link.download = filename; link.target = target; link.rel = 'noopener noreferrer';
    document.body.append(link); link.click(); link.remove();
}

function sourceFilename(href: string) {
    const name = new URL(href).pathname.split('/').pop() || '';
    try { return decodeURIComponent(name); } catch { return name; }
}

export function CardDownload({ slot, downloadValue, value, style, interactive, actionsEnabled, onClick }: {
    slot: CardSlotConfig; downloadValue: unknown; value: unknown; style: CSSProperties;
    interactive: boolean; actionsEnabled: boolean; onClick: (value: unknown) => void;
}) {
    const scope = usePageAssetScope(), cfg = slot.buttonConfig;
    const href = resourceHref(downloadValue || cfg?.downloadUrl || value, window.location.href);
    const [hovered, setHovered] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const pending = useRef<{ tab: Window; resolver: NonNullable<typeof scope>['resolver'] } | null>(null);
    useLayoutEffect(() => {
        setError(''); setBusy(false);
        return () => {
            const task = pending.current; pending.current = null;
            if (task) { task.resolver.dispose(); if (!task.tab.closed) task.tab.close(); }
        };
    }, [scope, href, interactive, actionsEnabled]);
    const activate = (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!interactive) return;
        onClick(value);
        if (!actionsEnabled || !href || pending.current) return;
        setError('');
        if (!scope) { setError('资源访问尚未就绪，请重试'); return; }
        if (!scope.resolver.isManaged(href)) { download(document, href, '_blank'); return; }
        const tab = window.open('', '_blank');
        if (!tab) { setError('请允许浏览器打开下载窗口'); return; }
        tab.opener = null;
        tab.document.title = '准备下载'; tab.document.body.textContent = '正在准备下载…';
        try {
            const task = { tab, resolver: scope.resolver.fork() }; pending.current = task; setBusy(true);
            void task.resolver.resolve(href).then(url => {
                if (pending.current !== task || tab.closed) return;
                tab.document.body.textContent = '下载请求已发出，可以关闭此窗口。';
                download(tab.document, url, '_self', sourceFilename(href));
            }).catch(reason => {
                if (pending.current !== task) return;
                if (!tab.closed) tab.close();
                setError(reason instanceof Error ? reason.message : '资源授权失败，请重试');
            }).finally(() => {
                task.resolver.dispose();
                if (pending.current === task) { pending.current = null; setBusy(false); }
            });
        } catch (reason) {
            if (!tab.closed) tab.close();
            setError(reason instanceof Error ? reason.message : '资源授权失败，请重试');
        }
    };
    const image = hovered && cfg?.hoverImage ? cfg.hoverImage : cfg?.defaultImage;
    return <><button type="button" className="screen-card-slot screen-card-download" data-slot-id={slot.id} aria-label={cfg?.text || '下载资源'} aria-disabled={!interactive || !actionsEnabled || !href} aria-busy={busy} disabled={!interactive} style={style} onClick={activate} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>{image && <LayoutImage src={image} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}{cfg?.text && <span style={{ fontSize: cfg.fontSize, color: cfg.fontColor }}>{cfg.text}</span>}</button>
        {error && <span role="alert" className="screen-card-download-error" style={{ left: slot.x, top: slot.y + slot.h }}>{error}</span>}</>;
}
