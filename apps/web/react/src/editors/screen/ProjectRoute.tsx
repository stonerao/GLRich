import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ComponentType } from 'react';
import { useHref, useLoaderData, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import type { Project } from '../../api/projects';
import { useAuth } from '../../app/auth';
import type { EditorProjectLoad } from '../../app/editor-loaders';
import { screenRouteResource } from './route-resource';
import type { ScreenWorkspace } from './ScreenWorkspace';
import { ScreenCanvas } from './ScreenCanvas';
import { PageNavigationProvider } from './controls/navigation/Context';
import { pageNavigationSearch, pageReference } from './controls/navigation/model';
import { SubrouteProvider } from './subroutes/Context';
import { defaultChild, findSubrouteViewport, previewCanvasKey, previewNavigationHref, previewPageUid, previewRouteHref, previewSubrouteUid, type RouteParameters } from './subroutes/model';
import { IndustrialPreviewBridge } from '../../features/agent/industrial/PreviewBridge';
import { PointDraftNavigation } from './plan/points/navigation';
import { PageManagerScope } from './pages/scope';
import { EmptyProject } from './pages/EmptyProject';
import { useDraftPreviewDocument } from './preview/draft';
import { useCliPreviewRuntime } from '../cli-runtime/preview';
import { CliCaptureBinding, type ScreenPreviewCapture } from './preview/cli-capture';
import { CliLayerControlBinding, type ScreenLayerControl } from './preview/cli-layer-control';
import { CliPageVariableBinding, type ScreenVariableControl } from './preview/cli-page-variables';
import { CliPageControlBinding, type ScreenPageControl } from './preview/cli-page-controls';
import { CliControlRegistryContext, type CliControlRegistry } from './controls/cli-runtime';
import type { CanvasRenderStatus } from './runtime/health';
import { EmbeddedCliRuntimeScope } from './w3d/cli-runtime';
import { useScreenDraftSync } from './sync/screen-draft';
import { ProjectRemoteOverlay, ProjectRemoteScope, useProjectRemoteScope } from './remote/Scope';
import type { OverviewMemory } from './overview/CanvasOverview';
import { isOverview, overviewPageSearch, overviewSearch } from './overview/route';
import './screen.css';

const CanvasOverview = lazy(() => import('./overview/CanvasOverview').then(module => ({ default: module.CanvasOverview })));
type EditingWorkspace = ComponentType<ComponentProps<typeof ScreenWorkspace>>;

export function ScreenProjectRoute({ Workspace, sourceEditor = false }: { Workspace?: EditingWorkspace; sourceEditor?: boolean }) {
    const { projectId = '' } = useParams();
    const readOnly = !Workspace;
    const owner = useRef({ projectId, readOnly, actor: readToken() });
    if (owner.current.projectId !== projectId || owner.current.readOnly !== readOnly) owner.current = { projectId, readOnly, actor: readToken() };
    const actor = owner.current.actor;
    return <PageManagerScope key={JSON.stringify([projectId, readOnly, actor])}><ProjectRemoteScope apiBaseUrl={new URL('/api', window.location.href).href}><PointDraftNavigation><ScreenRouteMode Workspace={Workspace} sourceEditor={sourceEditor} actor={actor} /></PointDraftNavigation></ProjectRemoteScope></PageManagerScope>;
}

function ScreenRouteMode({ Workspace, sourceEditor, actor }: { Workspace?: EditingWorkspace; sourceEditor: boolean; actor: string }) {
    const { projectId = '' } = useParams(), location = useLocation(), navigate = useNavigate();
    const query = new URLSearchParams(location.search), overview = Boolean(Workspace) && isOverview(query);
    const remote = useProjectRemoteScope();
    const memory = useRef<OverviewMemory>({ camera: null, lastPageUid: '', thumbnails: new Map() }).current;
    const rememberPage = useCallback((pageUid: string) => { memory.lastPageUid = pageUid; }, [memory]);
    const openPage = useCallback((pageUid: string) => {
        void navigate({ pathname: location.pathname, search: overviewPageSearch(location.search, pageUid), hash: location.hash });
    }, [navigate, location.pathname, location.search, location.hash]);
    useEffect(() => { if (overview) remote.stop(); }, [overview, remote]);
    const showOverview = (pageUid?: string) => {
        if (pageUid) rememberPage(pageUid);
        void navigate({ pathname: location.pathname, search: overviewSearch(location.search), hash: location.hash });
    };
    if (overview) return <CanvasOverview projectId={projectId} actor={actor} memory={memory} openPage={openPage} />;
    return <ScreenEditorRoute Workspace={Workspace} sourceEditor={sourceEditor} actor={actor} showOverview={Workspace ? showOverview : undefined} rememberPage={rememberPage} />;
}

function ScreenEditorRoute({ Workspace, sourceEditor, actor, showOverview, rememberPage }: { Workspace?: EditingWorkspace; sourceEditor?: boolean; actor: string; showOverview?: (pageUid?: string) => void; rememberPage: (pageUid: string) => void }) {
    const readOnly = !Workspace;
    const { projectId = '', '*': previewPath } = useParams();
    const location = useLocation(), navigate = useNavigate();
    const routerBase = useHref('/').replace(/\/$/, '');
    const previewLocation = new URL(routerBase + location.pathname + location.search + location.hash, window.location.origin).href;
    const previewRequest = useRef<{ href: string } | null>(null);
    const { user } = useAuth();
    const initial = useLoaderData<EditorProjectLoad<Project> | null>();
    const [query] = useSearchParams();
    const requestedPage = readOnly ? previewPageUid(query, previewPath) : pageReference(query);
    const releaseId = readOnly ? query.get('releaseId') || '' : '';
    const expectedRevision = readOnly && !releaseId ? query.get('expectedRevision') ?? undefined : undefined;
    const fixedPreview = Boolean(releaseId) || expectedRevision !== undefined;
    const [revision, retry] = useState(0);
    const [remoteStatus, setRemoteStatus] = useState<HTMLDivElement | null>(null);
    const previewRoot = useRef<HTMLDivElement>(null), capture = useRef<ScreenPreviewCapture | null>(null), renderStatus = useRef<CanvasRenderStatus | null>(null);
    const layerControl = useRef<ScreenLayerControl | null>(null);
    const variableControl = useRef<ScreenVariableControl | null>(null);
    const pageControl = useRef<ScreenPageControl | null>(null);
    const [controlRegistry] = useState<CliControlRegistry>(() => new Map());
    const scope = JSON.stringify([projectId, releaseId, expectedRevision, readOnly, actor]);
    const scopeKey = JSON.stringify([scope, revision]);
    type Resource = ReturnType<typeof screenRouteResource>;
    type LoadedPage = NonNullable<ReturnType<Resource['getSnapshot']>['loaded']>;
    const displayedEditor = useRef<{ scope: string; resource: Resource; loaded: LoadedPage } | null>(null);
    const editor = displayedEditor.current;
    const held = useRef<{ scopeKey: string; requested: string; resource: Resource } | null>(null);
    if (held.current?.scopeKey !== scopeKey || held.current.requested !== requestedPage &&
        (!readOnly || held.current.resource.getSnapshot().loaded?.page.pageUid !== requestedPage)) {
        const previousPages = editor?.loaded.project.pages;
        const home = previousPages?.find(page => Number(page.isHome) === 1) ?? previousPages?.[0];
        const retrying = revision > 0 && held.current?.requested === requestedPage;
        const reuseEditor = !retrying && !readOnly && editor?.scope === scope && editor.resource.getSnapshot().loaded === editor.loaded &&
            (requestedPage ? [editor.loaded.page.pageUid, editor.loaded.page.id].includes(requestedPage) : home?.pageUid === editor.loaded.page.pageUid);
        held.current = { scopeKey, requested: requestedPage, resource: reuseEditor ? editor.resource : screenRouteResource(
            JSON.stringify([scopeKey, requestedPage]), projectId, requestedPage, readOnly, actor, releaseId, expectedRevision,
            !retrying && initial?.actor === actor ? initial.project : undefined
        ) };
    }
    const resource = held.current.resource, { loaded, error, locked, emptyProject } = useSyncExternalStore(resource.subscribe, resource.getSnapshot, resource.getSnapshot);
    // 仅在提交时交接旧会话。保留当前画布不需要再渲染一次工作区。
    const previous = !loaded && !emptyProject ? editor : null;
    const activeResource = loaded && !loaded.readOnly ? resource : previous?.resource;
    useLayoutEffect(() => resource.acquire(), [resource]);
    useLayoutEffect(() => activeResource?.acquire(), [activeResource]);
    useLayoutEffect(() => {
        if (loaded && !loaded.readOnly) displayedEditor.current = { scope, resource, loaded };
        else if (loaded?.readOnly || emptyProject) displayedEditor.current = null;
    }, [scope, resource, loaded, emptyProject]);
    const remote = useProjectRemoteScope();
    const savedPreview = loaded?.session.getSnapshot().document;
    const draft = useDraftPreviewDocument(readOnly && !fixedPreview ? savedPreview : undefined, projectId, loaded?.page.pageUid || '', actor);
    const pages = loaded?.project.pages || [], current = loaded?.page;
    const subrouteUid = previewSubrouteUid(query, readOnly ? previewPath : undefined) ||
        pages.find(page => page.parentPageUid === current?.pageUid && [page.pageUid, page.id, page.sourcePageId].includes(requestedPage))?.pageUid || '';
    const href = (pageUid: string, params?: RouteParameters) => previewRouteHref(previewLocation, pages, current?.pageUid || '', pageUid, params).href;
    const switchPreview = (pageUid: string, target?: string, replace = false) => {
        const url = target || replace
            ? previewNavigationHref(target || previewLocation, pages, pageUid)
            : new URL(href(pageUid));
        if (loaded?.releaseId) url.searchParams.set('releaseId', loaded.releaseId);
        const requested = previewRequest.current?.href ?? (replace ? previewLocation : window.location.href);
        if (url.href === requested) return;
        const request = { href: url.href };
        previewRequest.current = request;
        const pathname = routerBase && url.pathname.startsWith(routerBase + '/') ? url.pathname.slice(routerBase.length) : url.pathname;
        const settle = () => { if (previewRequest.current === request) previewRequest.current = null; };
        // 实时画布持续更新，同一母页的子路由需立即提交，视口才能先显示切换提示。
        const switchChild = !replace && pages.some(page => page.pageUid === pageUid && page.parentPageUid === current?.pageUid);
        const state = replace ? location.state : { screenPreviewBack: projectId };
        void Promise.resolve(navigate({ pathname, search: url.search, hash: url.hash }, { replace, flushSync: switchChild, state })).then(settle, settle);
    };
    useEffect(() => {
        if (!readOnly || previewRequest.current || !current || !savedPreview || !findSubrouteViewport(draft || savedPreview)) return;
        const child = subrouteUid ? pages.find(page => page.pageUid === subrouteUid && page.parentPageUid === current.pageUid) : defaultChild(pages, current);
        if (child) switchPreview(child.pageUid, undefined, true);
    });
    useScreenDraftSync({
        project: loaded?.project, pageUid: loaded?.page.pageUid, session: !fixedPreview && loaded?.readOnly ? loaded.session : undefined,
        actor, accountId: user?.id || '', canRefresh: () => !draft || draft === savedPreview,
        refreshed: (project, page) => { if (loaded) resource.showSyncedPreview(loaded.session, project, page); },
    });
    const canControl = Boolean(readOnly && actor && loaded?.releaseId && ['OWNER', 'EDIT'].includes(loaded.project.currentUserPermission || ''));
    const cliPreview = useCliPreviewRuntime({
        projectId, actor, releaseId, pageUid: loaded?.page.pageUid, failed: Boolean(error || locked || emptyProject),
        allowed: canControl,
        navigate: uid => switchPreview(uid),
        setLayerVisibility: input => layerControl.current?.set(input) ?? { ok: false },
        inspectLayerVisibility: id => layerControl.current?.inspect(id) ?? { ok: false },
        runPageVariable: (action, target) => variableControl.current?.(action, target) ?? { ok: false, reason: 'unavailable' },
        runPageControl: (action, type, signal) => pageControl.current?.(action, type, signal) ?? { ok: false, reason: 'unavailable' },
        capture: async signal => {
            if (!capture.current) throw Error('预览画布尚未就绪');
            return capture.current(signal);
        },
    });
    useEffect(() => { if (error || locked || fixedPreview || emptyProject) remote.stop(); }, [remote, error, locked, fixedPreview, emptyProject]);
    useEffect(() => { if (loaded && !loaded.readOnly) rememberPage(loaded.page.pageUid); }, [loaded, rememberPage]);
    const failure = error ? <EmptyState title="无法打开页面" description={error} action={<div className="dialog-actions">
        {showOverview && <Button onClick={() => showOverview()}>返回总览</Button>}
        <Button onClick={() => retry(value => value + 1)}>重新加载</Button></div>} /> : locked ? <EmptyState title="页面正在编辑" description={(locked.lockUsername || '其他会话') + '正在编辑此页面。强制打开会使对方无法继续保存，请先确认。'} action={<div className="dialog-actions">
        {showOverview && <Button onClick={() => showOverview()}>返回总览</Button>}
        <Button onClick={() => { void navigate('/glrich/items'); }}>返回项目</Button>
        <Button onClick={() => { void navigate({ pathname: '/glrich/chart/preview/' + encodeURIComponent(projectId), search: pageNavigationSearch(location.search, locked.pageUid), hash: location.hash }); }}>只读预览</Button>
        <Button variant="primary" onClick={resource.forceOpen}>强制打开</Button></div>} /> : null;
    const workspace = loaded && !loaded.readOnly ? loaded : previous?.resource !== resource ? previous?.loaded : undefined;
    if (workspace && Workspace) return <Workspace project={workspace.project} page={workspace.page} session={workspace.session} actor={actor}
        lockSessionId={workspace.lockSessionId} sourceEditor={sourceEditor} showOverview={showOverview}
        canvasStatus={!loaded ? { pending: !failure, content: failure || <Spinner showLabel label="正在切换页面…" /> } : undefined} />;
    if (failure) return failure;
    if (emptyProject) return <EmptyProject project={emptyProject} actor={actor} reload={() => retry(value => value + 1)} opened={pageUid => {
        void navigate({ pathname: location.pathname, search: pageNavigationSearch(location.search, pageUid), hash: location.hash }, { replace: true });
    }} />;
    if (!loaded) return <div className="app-loading"><Spinner showLabel label="加载页面" /></div>;
    const document = draft || loaded.session.getSnapshot().document;
    const assets = (pageUid: string) => ({ modelCacheAccount: user?.id,
        ...(loaded.releaseId ? { releaseId: loaded.releaseId, readOnlySnapshot: true, contextKey: 'release:' + projectId + ':' + loaded.releaseId + ':' + pageUid } : {}) });
    const parent = pages.find(page => page.pageUid === loaded.page.pageUid) ?? loaded.page;
    const back = location.state?.screenPreviewBack === projectId ? () => { void navigate(-1); } : undefined;
    return <PageNavigationProvider project={loaded.project} pageUid={loaded.page.pageUid} href={href} onSwitch={switchPreview} back={back} parameterScope="page">
        <SubrouteProvider projectId={projectId} pages={pages} parent={parent} request={subrouteUid} viewportId={findSubrouteViewport(document)?.id}
            navigate={uid => switchPreview(uid)} assets={assets} draftActor={!fixedPreview ? actor : undefined}>
        <div ref={previewRoot} className="screen-preview screen-project-preview" data-release-id={loaded.releaseId} data-draft-revision={loaded.releaseId ? undefined : loaded.session.getSnapshot().draftRevision}>
            {cliPreview}
            <div ref={setRemoteStatus} />
            <EmbeddedCliRuntimeScope document={loaded.session.getSnapshot().document} identity={loaded.releaseId && canControl ? { actor, projectId, releaseId: loaded.releaseId, pageUid: loaded.page.pageUid } : null}>
            <CliControlRegistryContext.Provider value={canControl ? controlRegistry : null}>
            <ScreenCanvas key={loaded.page.pageUid + previewCanvasKey(previewLocation, pages)} document={document} sceneOwner={loaded.session} actor={actor} assetIdentity={assets(loaded.page.pageUid)} presentation
                onStatus={canControl ? value => { renderStatus.current = value; } : undefined}
                runtimeOverlay={<><IndustrialPreviewBridge project={loaded.project} page={loaded.page} />
                    {canControl && <><CliCaptureBinding root={previewRoot} capture={capture} status={renderStatus} /><CliLayerControlBinding root={previewRoot} control={layerControl} /><CliPageVariableBinding control={variableControl} /><CliPageControlBinding root={previewRoot} registry={controlRegistry} control={pageControl} /></>}
                    {!fixedPreview && <ProjectRemoteOverlay project={loaded.project} page={loaded.page} statusContainer={remoteStatus} navigate={uid => switchPreview(uid)} />}</>} />
            </CliControlRegistryContext.Provider>
            </EmbeddedCliRuntimeScope>
        </div></SubrouteProvider></PageNavigationProvider>;
}
