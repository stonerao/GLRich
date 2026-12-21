import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Home, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { readDocument } from '@w3d/screen-core';
import { Button, EmptyState, IconButton, Spinner } from '@w3d/ui';
import { ApiError } from '../../../../api/client';
import { fetchPublicSharePage, type PublicSharedProject } from '../../../../api/public-shares';
import { useResource } from '../../../data/useResource';
import { ScreenCanvas } from '../../../../editors/screen/ScreenCanvas';
import { PageNavigationProvider } from '../../../../editors/screen/controls/navigation/Context';
import { matchesPageReference } from '../../../../editors/screen/controls/navigation/model';
import { SubrouteProvider, type SubrouteNavigation } from '../../../../editors/screen/subroutes/Context';
import { defaultChild, findSubrouteViewport, previewCanvasKey, previewNavigationHref, previewRouteHref, previewSubrouteUid, type RouteParameters } from '../../../../editors/screen/subroutes/model';
import { ComponentRenderBoundary } from '../../../../editors/screen/runtime/health';
import { normalizeShareRouteNavConfig } from '../routeNavConfig';
import { createShareDemo, demoIdleTimeout, type ShareDemo } from '../demo/runtime';
import { DemoPageBridge } from '../demo/Bridge';
import { DemoStatus } from '../demo/Status';
import '../../../../editors/screen/screen.css';

function SharedCanvas({
    content,
    code,
    token,
    pageUid,
    demo,
    role,
    subroutes,
}: {
    content: string;
    code: string;
    token: string;
    pageUid: string;
    demo: ShareDemo | null;
    role: 'display' | 'control';
    subroutes: SubrouteNavigation;
}) {
    const document = useMemo(() => readDocument(content), [content]),
        identity = useMemo(
            () => ({
                shareCode: code,
                shareToken: token,
                pageUid,
                contextKey: 'share:' + code + ':' + pageUid
            }),
            [code, token, pageUid]
        );
    return (
        <SubrouteProvider {...subroutes} viewportId={findSubrouteViewport(document)?.id}>
            <ScreenCanvas document={document} assetIdentity={identity} fitPadding={0} presentation
                runtimeOverlay={demo && <DemoPageBridge demo={demo} pageUid={pageUid} role={role} />} />
        </SubrouteProvider>
    );
}

export function SharedPages({ project, recheck, reject }: {
    project: PublicSharedProject;
    recheck(): void;
    reject(credential: string): void;
}) {
    useEffect(() => {
        const previous = document.title;
        document.title = project.projectName || '分享项目';
        return () => {
            document.title = previous;
        };
    }, [project.projectName]);
    const token = project.shareToken,
        navigate = useNavigate(),
        { hash } = useLocation(),
        [search] = useSearchParams(),
        config = normalizeShareRouteNavConfig(project.routeNavConfig),
        [collapsed, setCollapsed] = useState(config.defaultCollapsed);
    const navigationPages = useMemo(
        () => project.pages.map((page) => ({ ...page, id: page.id || page.pageUid, pageUid: page.pageUid || page.id, pageName: page.pageName || '未命名页面', isHome: Number(page.isHome) })),
        [project.pages]
    );
    const displayPages = navigationPages.filter((page) => page.pageRole !== 'control');
    const showNavigation = config.visible && displayPages.length > 0;
    const home = displayPages.find((page) => page.isHome && !page.parentPageUid) || displayPages.find(page => !page.parentPageUid),
        requested = search.get('pageUid') || search.get('pageId') || search.get('page') || '';
    const matches = requested ? navigationPages.filter((page) => matchesPageReference(page, requested)) : [];
    const selectedMatch = requested ? matches.length === 1 ? matches[0] : undefined : home;
    const selected = selectedMatch?.parentPageUid
        ? navigationPages.find(page => page.pageUid === selectedMatch.parentPageUid) ?? selectedMatch
        : selectedMatch;
    const pageUid = selected?.pageUid || requested;
    const subrouteUid = previewSubrouteUid(search) || (selectedMatch && selectedMatch !== selected ? selectedMatch.pageUid : '');
    const loadSharePage = async (uid: string, signal: AbortSignal) => {
        try {
            return await fetchPublicSharePage(project.shareCode, uid, token, signal);
        } catch (reason) {
            if (!signal.aborted && reason instanceof ApiError && reason.status === 401) reject(token);
            throw reason;
        }
    };
    const page = useResource(
        project.releaseId + ':' + pageUid,
        signal => loadSharePage(pageUid, signal),
        Boolean(selected)
    );
    const releaseChanged = Boolean(page.data && page.data.releaseId !== project.releaseId);
    const href = (id: string, params?: RouteParameters) => previewRouteHref(window.location.href, navigationPages, pageUid, id, params).href;
    const switchPage = (id: string, target?: string, replace = false) => {
        const url = target || replace
            ? previewNavigationHref(target || window.location.href, navigationPages, id)
            : new URL(href(id));
        if (url.href !== window.location.href) return navigate({ search: url.search, hash: url.hash }, { replace });
    };
    useEffect(() => {
        if (!selected || !page.data || releaseChanged) return;
        const child = subrouteUid ? navigationPages.find(item => item.pageUid === subrouteUid && item.parentPageUid === pageUid) : defaultChild(navigationPages, selected);
        if (child) void switchPage(child.pageUid, undefined, true);
    });
    const navigation = useRef({ pageUid, switchPage });
    navigation.current = { pageUid, switchPage };
    const sessionId = search.get('demoSessionId') || '', idleTimeoutMs = demoIdleTimeout(search);
    const demo = useMemo(() => sessionId ? createShareDemo({
        shareCode: project.shareCode, releaseId: project.releaseId, token, sessionId, idleTimeoutMs,
        pages: navigationPages.filter(item => item.pageRole !== 'control').map(item => ({ pageUid: item.pageUid, pageName: item.pageName })),
        currentPage: () => navigation.current.pageUid, navigate: uid => { void navigation.current.switchPage(uid); }
    }) : null, [project.shareCode, project.releaseId, navigationPages, token, sessionId, idleTimeoutMs]);
    useEffect(() => () => { demo?.dispose(); }, [demo]);
    useEffect(() => { if (!selected || page.error || releaseChanged) demo?.stop(); }, [demo, selected, page.error, releaseChanged]);
    return (
        <main
            className={'public-share preset-' + config.preset}
            data-nav-position={config.position}
            style={
                {
                    '--share-accent': config.accentColor,
                    '--share-nav-width': config.width + 'px'
                } as CSSProperties
            }
        >
            <div className="public-share-body">
                {(showNavigation || demo) && (
                    <div className="public-share-controls">
                        {showNavigation && (
                            <IconButton
                                label={collapsed ? '展开页面导航' : '收起页面导航'}
                                size="sm"
                                aria-expanded={!collapsed}
                                aria-controls={collapsed ? undefined : 'public-share-navigation'}
                                onClick={() => setCollapsed((value) => !value)}
                            >
                                {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
                            </IconButton>
                        )}
                        {demo && <DemoStatus demo={demo} />}
                    </div>
                )}
                {showNavigation && !collapsed && (
                    <nav id="public-share-navigation" className="public-share-nav" aria-label="分享页面导航">
                        {config.showProjectName && <h2>{project.projectName}</h2>}
                        {displayPages.map((item) => (
                            <Link
                                key={item.pageUid}
                                to={{ search: new URL(href(item.pageUid)).search, hash }}
                                aria-current={item.pageUid === (subrouteUid || pageUid) ? 'page' : undefined}
                                onClick={() => { if (config.defaultCollapsed) setCollapsed(true); }}
                            >
                                {config.showPageIcon && (item.isHome ? <Home size={15} /> : <FileText size={15} />)}
                                <span className="public-share-nav-label">
                                    <span>{item.pageName}</span>
                                    {item.description && <small>{item.description}</small>}
                                </span>
                                {config.showHomeBadge && item.isHome && <small className="public-share-home-badge">首页</small>}
                            </Link>
                        ))}
                    </nav>
                )}
                <div className="public-share-stage" data-page-uid={pageUid}>
                    {!selected ? (
                        <EmptyState
                            title={
                                matches.length > 1 ? '页面标识不唯一，无法安全打开' : requested ? '目标页面不在此发布版本中' : '此发布版本没有展示页面'
                            }
                        />
                    ) : page.loading ? (
                        <div className="list-loading">
                            <Spinner label="读取发布页面" />
                        </div>
                    ) : releaseChanged ? (
                        <EmptyState title="分享已切换发布版本" action={<Button onClick={recheck}>重新加载发布版本</Button>} />
                    ) : page.error || !page.data?.publishedContentJson ? (
                        <EmptyState
                            title="发布页面读取失败"
                            description={page.error}
                            action={<Button onClick={recheck}>重新检查分享</Button>}
                        />
                    ) : (
                        <PageNavigationProvider
                            project={{
                                id: project.projectId,
                                pages: navigationPages,
                                pageFolders: project.pageFolders
                            }}
                            pageUid={pageUid}
                            location={window.location.href}
                            locationMode="browser"
                            parameterScope="page"
                            href={href}
                            onSwitch={switchPage}
                        >
                            <ComponentRenderBoundary identity={page.data}>
                                <SharedCanvas
                                    key={pageUid + previewCanvasKey(window.location.href, navigationPages)}
                                    content={page.data.publishedContentJson}
                                    code={project.shareCode}
                                    token={token}
                                    pageUid={pageUid}
                                    demo={demo}
                                    role={selected.pageRole === 'control' ? 'control' : 'display'}
                                    subroutes={{ projectId: project.projectId, parent: selected, pages: navigationPages, request: subrouteUid,
                                        navigate: uid => { void switchPage(uid); },
                                        assets: uid => ({ shareCode: project.shareCode, shareToken: token, pageUid: uid, contextKey: 'share:' + project.shareCode + ':' + uid }),
                                        load: async (child, signal) => {
                                            const result = await loadSharePage(child.pageUid, signal);
                                            if (result.releaseId !== project.releaseId || !result.publishedContentJson) throw Error('子页面不在当前发布版本中');
                                            return result.publishedContentJson;
                                        },
                                    }}
                                />
                            </ComponentRenderBoundary>
                        </PageNavigationProvider>
                    )}
                </div>
            </div>
        </main>
    );
}
