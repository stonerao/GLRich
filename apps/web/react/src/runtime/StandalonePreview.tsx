import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { readDocument, walkComponents } from '@w3d/screen-core';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import { standaloneApiBaseUrl, type StandalonePayload } from './export-payload';
import { readToken } from '../api/client';
import { ScreenCanvas } from '../editors/screen/ScreenCanvas';
import { PageNavigationProvider } from '../editors/screen/controls/navigation/Context';
import { SubrouteProvider } from '../editors/screen/subroutes/Context';
import { defaultChild, findSubrouteViewport, previewCanvasKey, previewNavigationHref, previewPageUid, previewRouteHref, previewSubrouteUid, type RouteParameters } from '../editors/screen/subroutes/model';
import { ProjectRemoteOverlay, ProjectRemoteScope, useProjectRemoteScope } from '../editors/screen/remote/Scope';
import { StandaloneAuth } from './StandaloneAuth';
import './standalone-auth.css';
import '../editors/screen/screen.css';

const StandaloneScene = lazy(() => import('./StandaloneScene').then(module => ({ default: module.StandaloneScene })));

export function StandalonePreview({ payload }: { payload: StandalonePayload }) {
    const apiBaseUrl = standaloneApiBaseUrl(), [token, setToken] = useState(readToken);
    const [requestedPage, setRequestedPage] = useState(() => new URLSearchParams(location.search).get('pageUid'));
    const scene = !requestedPage || !payload.pages.length ? payload.sceneData : undefined;
    const desktop = payload.desktop;
    const [savedDataMode, setSavedDataMode] = useState(desktop ? !desktop.live : !apiBaseUrl || Boolean(scene));
    const liveToken = !savedDataMode && apiBaseUrl ? token : '';
    const missing = Array.isArray(payload.exportWarnings?.dataSnapshots) ? payload.exportWarnings.dataSnapshots.length : 0;
    useEffect(() => {
        const sync = () => setToken(readToken());
        window.addEventListener('storage', sync); window.addEventListener('focus', sync);
        return () => { window.removeEventListener('storage', sync); window.removeEventListener('focus', sync); };
    }, []);
    useEffect(() => {
        if (!payload.sceneData) return;
        const back = () => setRequestedPage(new URLSearchParams(location.search).get('pageUid'));
        window.addEventListener('popstate', back);
        return () => window.removeEventListener('popstate', back);
    }, [payload.sceneData]);
    const dataMode = desktop ? [
        desktop.live ? `${desktop.live} 个实时来源` : '本地运行',
        desktop.snapshots ? `${desktop.snapshots} 个离线快照` : '',
        desktop.platform && !liveToken ? '连接业务账号后读取平台数据' : ''
    ].filter(Boolean).join(' · ') : scene ? (savedDataMode ? '已保存的三维场景' : liveToken ? '实时数据' : '连接业务账号后读取实时数据') :
        savedDataMode ? '保存的数据 · 非实时 · 蓝图事件已停用' + (missing ? ` · ${missing} 个组件无保存数据` : '') : '实时来源';
    return <>
        {scene ? <Suspense fallback={<div className="app-loading"><Spinner label="加载三维场景" /></div>}>
            <StandaloneScene payload={payload} sceneData={scene} liveToken={liveToken} />
        </Suspense> : <ProjectRemoteScope key={JSON.stringify([payload.project.id, apiBaseUrl, token, savedDataMode])} apiBaseUrl={apiBaseUrl}>
            <StandaloneContent payload={payload} savedDataMode={savedDataMode} />
        </ProjectRemoteScope>}
        <div className="standalone-data-mode" role="group" aria-label="运行包数据模式"><span role="status">{dataMode}</span>
            {!desktop && (!scene || apiBaseUrl) && <Button size="sm" variant="secondary" onClick={() => setSavedDataMode(value => !value)}>{savedDataMode ? '尝试实时来源' : '查看保存的数据'}</Button>}
        </div>
        {apiBaseUrl && !savedDataMode && <StandaloneAuth apiBaseUrl={apiBaseUrl} token={token} onTokenChange={setToken} />}</>;
}
function StandaloneContent({ payload, savedDataMode }: { payload: StandalonePayload; savedDataMode: boolean }) {
    const remote = useProjectRemoteScope();
    const [remoteStatus, setRemoteStatus] = useState<HTMLDivElement | null>(null);
    const homePage = payload.pages.find(page => Number(page.isHome) === 1) || payload.pages[0];
    const home = payload.homePageUid || homePage?.pageUid || homePage?.id;
    const [routeLocation, setRouteLocation] = useState(() => location.href);
    const search = new URL(routeLocation).searchParams;
    const pageUid = previewPageUid(search) || home;
    const matches = payload.pages.filter(item => item.pageUid === pageUid || item.id === pageUid);
    const requested = matches.length === 1 ? matches[0] : undefined;
    const page = requested?.parentPageUid ? payload.pages.find(item => item.pageUid === requested.parentPageUid) : requested;
    const subrouteUid = previewSubrouteUid(search) || (requested?.parentPageUid ? requested.pageUid : '');
    const missingData = useMemo(() => {
        const missing = new Map<string, Set<string>>();
        if (savedDataMode) for (const warning of payload.exportWarnings?.dataSnapshots || []) {
            if (!warning.modelSnapshotMissing) continue;
            const ids = missing.get(warning.pageUid) || new Set<string>();
            ids.add(warning.componentId); missing.set(warning.pageUid, ids);
        }
        return missing;
    }, [payload.exportWarnings, savedDataMode]);
    const document = useMemo(() => {
        if (!page) return null;
        const content = readDocument(page.contentJson || '{}');
        const missing = missingData.get(page.pageUid || page.id);
        if (missing) for (const component of walkComponents(content.componentList)) {
            if (missing.has(component.id)) component.option.dataset = null;
        }
        return { ...content, editCanvasConfig: { ...content.editCanvasConfig, projectId: payload.project.id, pageUid: page.pageUid || page.id } };
    }, [page, payload.project.id, missingData]);
    useEffect(() => { if (!page || !document) remote.stop(); }, [remote, page, document]);
    useEffect(() => { window.document.title = payload.project.projectName; }, [payload.project.projectName]);
    useEffect(() => { const back = () => setRouteLocation(location.href); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
    const href = (uid: string, params?: RouteParameters) => previewRouteHref(window.location.href, payload.pages, page?.pageUid || '', uid, params).href;
    const switchPage = (uid: string, target?: string, replace = false) => {
        const next = target || replace ? previewNavigationHref(target || location.href, payload.pages, uid).href : href(uid);
        if (next === location.href) return;
        if (replace) window.history.replaceState(null, '', next);
        else window.history.pushState(null, '', next);
        setRouteLocation(next);
    };
    const viewport = document && findSubrouteViewport(document);
    useEffect(() => {
        if (!page || !viewport) return;
        const child = subrouteUid ? payload.pages.find(item => item.pageUid === subrouteUid && item.parentPageUid === page.pageUid) : defaultChild(payload.pages, page);
        if (child) switchPage(child.pageUid, undefined, true);
    });
    if (!document || !page) return <EmptyState title={matches.length > 1 ? '页面标识不唯一，无法安全打开' : payload.pages.length ? '目标页面不在运行包中' : '运行包中没有页面'} />;
    return <PageNavigationProvider project={{ ...payload.project, pages: payload.pages, pageFolders: payload.pageFolders ?? payload.project.pageFolders }} pageUid={page.pageUid || page.id} href={href} onSwitch={switchPage} parameterScope="page">
        <SubrouteProvider projectId={payload.project.id} parent={page} pages={payload.pages} request={subrouteUid} viewportId={viewport?.id}
            navigate={uid => switchPage(uid)} savedDataMode={savedDataMode} missingData={missingData}>
        <main className="screen-preview screen-project-preview" aria-label={payload.project.projectName}>
            <div ref={setRemoteStatus} />
            <ScreenCanvas key={(page.pageUid || page.id) + previewCanvasKey(routeLocation, payload.pages) + (savedDataMode ? ':saved' : ':live')} document={document} presentation savedDataMode={savedDataMode} eventsEnabled={Boolean(payload.desktop) || !savedDataMode}
                runtimeOverlay={savedDataMode ? undefined : <ProjectRemoteOverlay project={{ ...payload.project, pages: payload.pages }} page={page} statusContainer={remoteStatus} navigate={switchPage} />} />
        </main>
    </SubrouteProvider></PageNavigationProvider>;
}
