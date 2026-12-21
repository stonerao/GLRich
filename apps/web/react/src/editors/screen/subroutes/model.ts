import type { ProjectPage } from '../../../api/projects';
import { walkComponents, type ScreenDocument } from '@w3d/screen-core';
import { isRouteParameterName, isSystemRouteParameter, SUBROUTE_PARAMETER_PREFIX } from '@w3d/screen-core/blueprint';

export type RouteParameters = Readonly<Record<string, string>>;
export type RouteParameterScope = 'page' | 'subroute';

export const subrouteViewportKey = 'SubrouteViewport';

export function sceneSubroutePageUids(option: Record<string, unknown>) {
    return Array.isArray(option.subroutePageUids) ? option.subroutePageUids : [];
}

export function findSubrouteViewport(document: ScreenDocument) {
    for (const component of walkComponents(document.componentList)) {
        if ((component.key || component.chartConfig?.key) === subrouteViewportKey) return component;
    }
}

export function detachPageSubroutes(pages: ProjectPage[], parentUid: string) {
    const parent = pages.find(page => page.pageUid === parentUid);
    if (!parent || !pages.some(page => page.parentPageUid === parentUid)) return pages;
    return pages.map(page => page.parentPageUid === parentUid
        ? { ...page, parentPageUid: null, folderId: parent.folderId ?? null }
        : page === parent ? { ...page, defaultChildPageUid: null } : page);
}

export function childPages(pages: ProjectPage[], parentPageUid: string) {
    return pages.filter(page => page.parentPageUid === parentPageUid)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export function availableSubroutes(pages: ProjectPage[], currentPageUid: string) {
    const current = pages.find(page => page.pageUid === currentPageUid);
    return childPages(pages, current?.parentPageUid || currentPageUid);
}

export function defaultChild(pages: ProjectPage[], parent: ProjectPage) {
    const children = childPages(pages, parent.pageUid);
    return children.find(page => page.pageUid === parent.defaultChildPageUid) ?? children[0];
}

export function previewPageUid(search: URLSearchParams, path = '') {
    return previewPath(path)?.parent || search.get('pageUid') || search.get('pageId') || search.get('page') || '';
}

export function previewSubrouteUid(search: URLSearchParams, path = '') {
    return previewPath(path)?.child || search.get('subPageUid') || '';
}

function previewPath(path: string) {
    const match = path.match(/^(?:.*\/glrich\/chart\/preview\/[^/]+\/)?p\/([^/]+)(?:\/sub\/([^/]+))?\/?$/);
    if (!match) return;
    try { return { parent: decodeURIComponent(match[1]), child: match[2] && decodeURIComponent(match[2]) }; }
    catch { return; }
}

export function subrouteHref(location: string, parentUid: string, childUid = '') {
    const url = new URL(location);
    const online = url.pathname.match(/^(.*\/glrich\/chart\/preview\/[^/]+)(?:\/p\/[^/]+(?:\/sub\/[^/]+)?)?\/?$/);
    url.searchParams.delete('pageId');
    url.searchParams.delete('page');
    url.searchParams.delete('subPageUid');
    url.searchParams.set('pageUid', parentUid);
    if (online) {
        url.pathname = online[1] + (childUid ? '/p/' + encodeURIComponent(parentUid) + '/sub/' + encodeURIComponent(childUid) : '');
    } else if (childUid) url.searchParams.set('subPageUid', childUid);
    return url;
}

export function previewTarget(pages: ProjectPage[], parent: ProjectPage, requested: string) {
    const children = childPages(pages, parent.pageUid);
    const child = requested ? children.find(page => page.pageUid === requested) : defaultChild(pages, parent);
    return { child, missing: Boolean(requested && !child) };
}

export function previewCanvasKey(location: string, pages: ProjectPage[]) {
    const url = previewParameterLocation(location, pages);
    for (const key of ['subPageUid', 'pageUid', 'pageId', 'page']) url.searchParams.delete(key);
    for (const key of [...url.searchParams.keys()]) if (key.startsWith(SUBROUTE_PARAMETER_PREFIX)) url.searchParams.delete(key);
    return url.search + url.hash;
}

export function previewNavigationHref(location: string, pages: ProjectPage[], pageUid: string) {
    const page = pages.find(page => page.pageUid === pageUid);
    return page?.parentPageUid
        ? subrouteHref(previewParameterLocation(location, pages).href, page.parentPageUid, page.pageUid)
        : subrouteHref(location, pageUid);
}

export function previewParameterLocation(location: string, pages: ProjectPage[]) {
    const url = new URL(location);
    if (previewSubrouteUid(url.searchParams, url.pathname) ||
        [...url.searchParams.keys()].some(key => key.startsWith(SUBROUTE_PARAMETER_PREFIX))) return url;
    const requested = previewPageUid(url.searchParams, url.pathname);
    if (!requested || !pages.some(page => page.parentPageUid && [page.pageUid, page.id, page.sourcePageId].includes(requested))) return url;
    // 旧链接直接使用子页标识时，平铺参数属于该子页。
    for (const name of new Set(url.searchParams.keys())) {
        if (!isRouteParameterName(name)) continue;
        for (const value of url.searchParams.getAll(name)) url.searchParams.append(SUBROUTE_PARAMETER_PREFIX + name, value);
        url.searchParams.delete(name);
    }
    return url;
}

export function previewRouteHref(location: string, pages: ProjectPage[], currentPageUid: string, pageUid: string, parameters?: RouteParameters) {
    const target = pages.find(page => page.pageUid === pageUid);
    const url = previewNavigationHref(location, pages, pageUid);
    const keepParent = target?.parentPageUid ? target.parentPageUid === currentPageUid : parameters === undefined;
    for (const name of [...url.searchParams.keys()]) {
        if (name.startsWith(SUBROUTE_PARAMETER_PREFIX) || !keepParent && !isSystemRouteParameter(name)) {
            url.searchParams.delete(name);
        }
    }
    const prefix = target?.parentPageUid ? SUBROUTE_PARAMETER_PREFIX : '';
    for (const [name, value] of Object.entries(parameters || {}).sort(([a], [b]) => a.localeCompare(b))) {
        if (isRouteParameterName(name)) url.searchParams.set(prefix + name, value);
    }
    return url;
}

export function scopedRouteSearch(search: string, scope: RouteParameterScope) {
    const result = new URLSearchParams();
    for (const [name, value] of new URLSearchParams(search)) {
        const child = name.startsWith(SUBROUTE_PARAMETER_PREFIX);
        if (scope === 'subroute' && child) {
            const key = name.slice(SUBROUTE_PARAMETER_PREFIX.length);
            if (isRouteParameterName(key)) result.append(key, value);
        } else if (scope === 'page' && !child) {
            result.append(name, value);
        }
    }
    const query = result.toString();
    return query ? '?' + query : '';
}
