import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@w3d/ui';
import { usePageAssetScope } from '../../../../api/assets/provider';

export function ResourceLink({ href, children, interactive }: { href: string; children: ReactNode; interactive: boolean }) {
    const scope = usePageAssetScope(), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const pending = useRef<{ tab: Window; resolver: NonNullable<typeof scope>['resolver'] } | null>(null);

    useLayoutEffect(() => {
        setError(''); setBusy(false);
        return () => {
            const task = pending.current; pending.current = null;
            if (task) { task.resolver.dispose(); if (!task.tab.closed) task.tab.close(); }
        };
    }, [scope, href, interactive]);

    if (!interactive) return <span>{children}</span>;
    if (scope && !scope.resolver.isManaged(href)) return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

    const open = () => {
        if (!scope || pending.current) return;
        setError('');
        const tab = window.open('', '_blank');
        if (!tab) { setError('请允许浏览器打开资源窗口'); return; }
        tab.opener = null; tab.document.title = '准备打开资源'; tab.document.body.textContent = '正在准备资源…';
        try {
            const task = { tab, resolver: scope.resolver.fork() }; pending.current = task; setBusy(true);
            void task.resolver.resolve(href).then(url => {
                if (pending.current === task && !tab.closed) tab.location.replace(url);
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

    return <><Button type="button" variant="ghost" className="screen-table-resource-link" disabled={!scope || busy} aria-busy={busy} onClick={open}>{children}</Button>
        {error && <span role="alert" className="form-error">{error}</span>}</>;
}
