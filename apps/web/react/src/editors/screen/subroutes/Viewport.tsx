import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, FieldRow, LoadingOverlay, Select } from '@w3d/ui';
import { readDocument, walkComponents } from '@w3d/screen-core';
import type { ProjectPage } from '../../../api/projects';
import { standaloneExportPayload } from '../../../runtime/export-payload';
import { useResource } from '../../../features/data/useResource';
import { dataNavigationLocation, PageNavigationProvider, usePageNavigation } from '../controls/navigation/Context';
import { CliControlRegistryContext } from '../controls/cli-runtime';
import { ScreenCanvas } from '../ScreenCanvas';
import { useDraftPreviewDocument } from '../preview/draft';
import { ComponentRenderBoundary } from '../runtime/health';
import { SubrouteContext, useSubroutes, type SubrouteNavigation } from './Context';
import type { ScreenInspectorProps, ScreenRendererProps } from '../types';
import './viewport.css';

export function SubrouteViewportRenderer({ component, editing }: ScreenRendererProps) {
    const subroutes = useSubroutes(), child = subroutes?.child;
    if (!subroutes) return null;
    if (subroutes.viewportId && subroutes.viewportId !== component.id) {
        return editing ? <div className="screen-subroute-message">当前页面使用另一处子路由视口</div> : null;
    }
    return <div className="screen-subroute-viewport" data-authoring={editing || undefined}>
        {child ? <>
            {editing && <span className="screen-subroute-label">{child.pageName} · 双击编辑</span>}
            <ChildViewport child={child} subroutes={subroutes} editing={Boolean(editing)} />
        </> : <div className="screen-subroute-message" role="status">
            {subroutes.missing ? '子页面不可用' : editing ? '在页面面板中新建子路由' : ''}
        </div>}
    </div>;
}

type ChildProps = { child: ProjectPage; subroutes: SubrouteNavigation; editing: boolean };

function ChildViewport({ child, subroutes, editing }: ChildProps) {
    const navigation = usePageNavigation();
    const location = dataNavigationLocation(navigation) ?? window.location.href;
    const lastLocation = useRef(location);
    const [displayedUid, setDisplayedUid] = useState(child.pageUid);
    const switching = !editing && displayedUid !== child.pageUid;
    const displayed = switching ? subroutes.pages.find(page => page.pageUid === displayedUid && page.parentPageUid === child.parentPageUid) : child;
    useLayoutEffect(() => {
        if (!switching) lastLocation.current = location;
    }, [switching, location]);
    useLayoutEffect(() => {
        const uid = child.pageUid;
        if (displayedUid === uid) return;
        if (editing || document.hidden) { setDisplayedUid(uid); return; }
        let frame = 0, timeout: ReturnType<typeof setTimeout>;
        const show = () => {
            cancelAnimationFrame(frame);
            clearTimeout(timeout);
            setDisplayedUid(uid);
        };
        // 先让浏览器画出切换提示，再卸载可能很重的旧三维场景。
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(show); });
        timeout = setTimeout(show, 150);
        const onVisibility = () => { if (document.hidden) show(); };
        document.addEventListener('visibilitychange', onVisibility);
        return () => { cancelAnimationFrame(frame); clearTimeout(timeout); document.removeEventListener('visibilitychange', onVisibility); };
    }, [child.pageUid, displayedUid, editing]);

    return <>
        <div className="screen-subroute-content" inert={editing || switching || undefined} aria-busy={switching || undefined}>
            {displayed && <ComponentRenderBoundary key={displayed.pageUid} identity={displayed.contentJson ?? displayed.pageUid}>
                <ChildScreen child={displayed} subroutes={subroutes} editing={editing} leavingLocation={switching ? lastLocation.current : undefined} />
            </ComponentRenderBoundary>}
        </div>
        {switching && <LoadingOverlay visible className="screen-subroute-loading" message={'正在打开' + child.pageName} />}
    </>;
}

function ChildScreen({ child, subroutes, editing, leavingLocation }: ChildProps & { leavingLocation?: string }) {
    const navigation = usePageNavigation();
    const load = subroutes.load;
    const remote = useResource(child.pageUid, signal => load?.(child, signal) ?? Promise.resolve(''), child.contentJson === undefined && Boolean(load));
    const content = child.contentJson ?? remote.data;
    const identity = subroutes.assets?.(child.pageUid);
    const missingData = subroutes.missingData?.get(child.pageUid);
    const saved = useMemo(() => {
        if (!content) return null;
        const document = readDocument(content, { width: child.width, height: child.height });
        document.editCanvasConfig.projectId = subroutes.projectId;
        document.editCanvasConfig.pageUid = child.pageUid;
        if (missingData) for (const component of walkComponents(document.componentList)) {
            if (missingData.has(component.id)) component.option.dataset = null;
        }
        return document;
    }, [content, child.pageUid, child.width, child.height, subroutes.projectId, missingData]);
    const document = useDraftPreviewDocument(subroutes.draftActor ? saved ?? undefined : undefined, subroutes.projectId, child.pageUid, subroutes.draftActor || '') ?? saved;
    if (remote.loading && !content) return <LoadingOverlay visible className="screen-subroute-loading" message={'正在读取' + child.pageName} />;
    if (!document) return <div className="screen-subroute-message" role="status">子页面不可用{remote.error && <Button size="sm" onClick={remote.reload}>重试</Button>}</div>;
    const canvas = <SubrouteContext.Provider value={null}><CliControlRegistryContext.Provider value={null}>
        <ScreenCanvas document={document} presentation embedded assetIdentity={identity} savedDataMode={subroutes.savedDataMode} eventsEnabled={!editing && (!subroutes.savedDataMode || Boolean(standaloneExportPayload()?.desktop))} />
    </CliControlRegistryContext.Provider></SubrouteContext.Provider>;
    return navigation ? <PageNavigationProvider {...navigation} location={leavingLocation ?? navigation.location}
        locationMode={leavingLocation ? 'isolated' : navigation.locationMode} pageUid={child.pageUid} parameterScope="subroute" onSwitch={navigation.switchPage}>{canvas}</PageNavigationProvider> : canvas;
}

export function SubrouteViewportInspector({ disabled }: ScreenInspectorProps) {
    const subroutes = useSubroutes(), child = subroutes?.child;
    if (!subroutes?.children.length) return <p className="muted">在左侧页面面板中为当前页面新建子路由。</p>;
    return <>
        <FieldRow label="查看子页面"><Select label="查看子页面" value={child?.pageUid} disabled={disabled}
            options={subroutes.children.map(page => ({ value: page.pageUid, label: page.pageName }))} onValueChange={subroutes.show} /></FieldRow>
        {child && <Button size="sm" variant="secondary" disabled={disabled} onClick={() => subroutes.edit?.(child.pageUid)}>编辑此子页</Button>}
    </>;
}

