import type { DataRecord } from '@w3d/screen-core';
import type { PageFolder, ProjectPage } from '../../../../api/projects';

export type NavRow = { type: 'page'; key: string; depth: number; page: ProjectPage } | { type: 'group'; key: string; id: string; depth: number; label: string; count: number; collapsible: boolean };
export function matchesPageReference(page: Pick<ProjectPage, 'id' | 'pageUid' | 'sourcePageId'>, value: string) {
    return page.id === value || page.pageUid === value || page.sourcePageId === value;
}
export function navigationRows(pages: ProjectPage[], folders: PageFolder[], option: DataRecord, expanded: (id: string) => boolean): NavRow[] {
    const pageIds = new Set(Array.isArray(option.selectedPageIds) ? option.selectedPageIds.map(String) : []), folderIds = new Set(Array.isArray(option.selectedFolderIds) ? option.selectedFolderIds.map(String) : []);
    if (option.sourceMode === 'manualPages') {
        for (const id of pageIds) if (pages.filter(page => matchesPageReference(page, id)).length > 1) throw new Error('页面导航引用不唯一：' + id);
    }
    const source = pages.map(page => ({ ...page, id: page.id || page.pageUid, pageUid: page.pageUid || page.id, pageName: page.pageName || '未命名页面' }))
        .filter(page => option.sourceMode === 'manualPages' && pageIds.size ? [page.id, page.pageUid, page.sourcePageId].some(id => id !== undefined && pageIds.has(id)) : option.sourceMode === 'folders' && folderIds.size ? Boolean(page.folderId && folderIds.has(page.folderId)) : true);
    if (option.homeFirst) source.sort((a, b) => Number(Number(b.isHome) === 1) - Number(Number(a.isHome) === 1));
    if (option.groupMode !== 'grouped') return source.map(page => ({ type: 'page', key: 'page:' + page.pageUid, depth: 0, page }));
    const availableFolders = folders.filter(folder => option.sourceMode !== 'folders' || !folderIds.size || folderIds.has(folder.id)), byId = new Map(availableFolders.map(folder => [folder.id, folder]));
    if (byId.size !== availableFolders.length) throw new Error('页面文件夹标识重复');
    for (const folder of availableFolders) { const seen = new Set<string>(); let current: PageFolder | undefined = folder; while (current) { if (seen.has(current.id)) throw new Error('页面文件夹存在循环引用'); seen.add(current.id); current = current.parentId ? byId.get(current.parentId) : undefined; } }
    const children = (id?: string) => availableFolders.filter(folder => id ? folder.parentId === id : !folder.parentId || !byId.has(folder.parentId)).sort((a, b) => Number(a.order || 0) - Number(b.order || 0) || a.name.localeCompare(b.name));
    const rows: NavRow[] = [], pageRows = (items: ProjectPage[], depth: number) => items.forEach(page => rows.push({ type: 'page', key: 'page:' + page.pageUid, depth, page }));
    const group = (id: string, label: string, count: number, depth: number) => { rows.push({ type: 'group', key: 'group:' + id, id, label, count, depth, collapsible: Boolean(option.folderCollapsible) }); return !option.folderCollapsible || expanded(id); };
    const append = (folder: PageFolder, depth: number) => {
        const items = source.filter(page => page.folderId === folder.id), nested = children(folder.id), title = option.showFolderTitle === true;
        if (title && !group(folder.id, folder.name, items.length + nested.length, depth)) return;
        pageRows(items, depth + Number(title)); nested.forEach(child => append(child, depth + Number(title)));
    };
    const roots = source.filter(page => !page.folderId || !byId.has(page.folderId));
    if (option.sourceMode !== 'folders') { if (option.showRootGroup && roots.length) { if (group('__root__', '根目录', roots.length, 0)) pageRows(roots, 1); } else pageRows(roots, 0); }
    children().forEach(folder => append(folder, 0)); return rows;
}
export function pageReference(params: URLSearchParams) {
    return params.get('pageUid') || params.get('pageId') || params.get('page') || '';
}
export function pageNavigationSearch(search: string, pageUid: string) {
    const params = new URLSearchParams(search);
    params.set('pageUid', pageUid);
    params.delete('pageId');
    params.delete('page');
    return '?' + params;
}
export function pageNavigationHref(location: string, pageUid: string) {
    const url = new URL(location);
    url.search = pageNavigationSearch(url.search, pageUid);
    return url.toString();
}
export function resolveNavigationTarget(target: string, pages: ProjectPage[], href: (pageUid: string) => string, base: string) {
    const findPage = (id: string) => { const matches = pages.filter(page => matchesPageReference(page, id)); if (matches.length > 1) throw new Error('导航目标页面标识不唯一：' + id); return matches[0]; };
    const page = findPage(target); if (page) { const pageUid = page.pageUid || page.id; return { pageUid, href: href(pageUid) }; }
    if (!/^(?:[a-z][a-z\d+.-]*:|\/|\.\.?\/|\?|#)/i.test(target)) throw new Error('导航目标页面不存在：' + target);
    const url = new URL(target, base); if (!['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol)) throw new Error('导航地址协议不支持');
    const current = new URL(base);
    if (target.split('#', 1)[0].includes('?') && url.origin === current.origin && url.pathname === current.pathname) {
        const id = pageReference(url.searchParams);
        const match = id ? findPage(id) : undefined;
        if (match) { const pageUid = match.pageUid || match.id; return { pageUid, href: pageNavigationHref(url.href, pageUid) }; }
    }
    return { pageUid: '', href: url.toString() };
}
