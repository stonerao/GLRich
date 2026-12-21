import { useMemo, useState } from 'react';
import { readDocument } from '@w3d/screen-core';
import { EmptyState, Select } from '@w3d/ui';
import type { ProjectTemplateDetail } from '../../../../api/project-templates';
import { ScreenCanvas } from '../../../../editors/screen/ScreenCanvas';
import { PageNavigationProvider } from '../../../../editors/screen/controls/navigation/Context';
import { pageNavigationHref } from '../../../../editors/screen/controls/navigation/model';
import { ComponentRenderBoundary } from '../../../../editors/screen/runtime/health';
import '../../../../editors/screen/screen.css';

function PreviewPage({ content, contextKey }: { content: string; contextKey: string }) {
    const document = useMemo(() => readDocument(content), [content]);
    const identity = useMemo(() => ({ contextKey, readOnlySnapshot: true }), [contextKey]);
    return <ScreenCanvas document={document} assetIdentity={identity} presentation />;
}

export function TemplateScreenPreview({ template, contextPrefix = 'template', emptyTitle = '当前模板页面暂无可渲染内容' }: { template: Pick<ProjectTemplateDetail, 'id' | 'projectId' | 'releaseId' | 'pages' | 'pageFolders' | 'homePageUid'>; contextPrefix?: string; emptyTitle?: string }) {
    const pages = template.pages || [], home = pages.find(page => page.pageUid === template.homePageUid) || pages.find(page => Number(page.isHome) === 1) || pages[0];
    const [base] = useState(() => { const url = new URL(window.location.href); url.search = ''; url.hash = ''; return url.href; });
    const [location, setLocation] = useState(() => home ? pageNavigationHref(base, home.pageUid) : base);
    const requestedUid = new URL(location).searchParams.get('pageUid') || '', page = pages.find(item => item.pageUid === requestedUid) || home, pageUid = page?.pageUid || '';
    if (!page) return <EmptyState title={emptyTitle} />;
    return <div className="template-screen-preview"><div className="template-preview-toolbar"><Select label="预览页面" value={pageUid} onValueChange={id => setLocation(pageNavigationHref(base, id))} options={pages.map(page => ({ value: page.pageUid, label: page.pageName + (Number(page.isHome) === 1 ? ' · 首页' : '') }))} /></div>
        <div className="template-preview-stage" data-preview-page-uid={pageUid}>{page.contentJson?.trim() ? <PageNavigationProvider project={{ id: template.projectId, pages, pageFolders: template.pageFolders }} pageUid={pageUid} location={location} locationMode="isolated" href={id => pageNavigationHref(location, id)} onSwitch={(id, target) => setLocation(target || pageNavigationHref(location, id))}>
            <ComponentRenderBoundary identity={page}><PreviewPage key={location} content={page.contentJson} contextKey={contextPrefix + ':' + template.id + ':' + template.releaseId + ':' + page.pageUid} /></ComponentRenderBoundary>
        </PageNavigationProvider> : <EmptyState title={emptyTitle} />}</div>
    </div>;
}
