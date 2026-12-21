import type { PageFolder, ProjectPage } from '../../../api/projects';
import { editorStorageKey, readEditorStorage } from '../../../shared/editor-storage';

export type PageTreeNode =
    | { type: 'folder'; folder: PageFolder; children: PageTreeNode[] }
    | { type: 'page'; page: ProjectPage; children: PageTreeNode[] };

const sortPages = (a: ProjectPage, b: ProjectPage) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.pageName.localeCompare(b.pageName);
const pageFolder = (page: ProjectPage, folders: ReadonlySet<string>) => page.folderId && folders.has(page.folderId) ? page.folderId : null;
export type PageDropTarget = { pageUid: string; position: 'before' | 'after' } | { folderId: string | null };

export function pageDropDestination(pages: ReadonlyMap<string, ProjectPage>, folders: ReadonlySet<string>, sourceUid: string, target: PageDropTarget) {
    const source = pages.get(sourceUid);
    if (!source) return null;
    const parentPageUid = source.parentPageUid || null;
    if ('folderId' in target) {
        if (parentPageUid || target.folderId !== null && !folders.has(target.folderId)) return null;
        return { parentPageUid, folderId: target.folderId };
    }
    const peer = pages.get(target.pageUid);
    if (!peer || source === peer || parentPageUid !== (peer.parentPageUid || null)) return null;
    return { parentPageUid, folderId: pageFolder(peer, folders) };
}

export function planPageDrop(pages: ProjectPage[], folders: PageFolder[], sourceUid: string, target: PageDropTarget) {
    const folderIds = new Set(folders.map(folder => folder.id)), pagesByUid = new Map(pages.map(page => [page.pageUid, page]));
    const destination = pageDropDestination(pagesByUid, folderIds, sourceUid, target);
    if (!destination) return null;
    const { parentPageUid, folderId } = destination;
    const siblings = pages.filter(page => parentPageUid ? page.parentPageUid === parentPageUid
        : !page.parentPageUid && pageFolder(page, folderIds) === folderId).sort(sortPages);
    const from = siblings.findIndex(page => page.pageUid === sourceUid);
    const order = siblings.filter(page => page.pageUid !== sourceUid);
    const index = 'folderId' in target ? order.length : order.findIndex(page => page.pageUid === target.pageUid) + Number(target.position === 'after');
    if (index === from) return null;
    const source = pagesByUid.get(sourceUid)!;
    order.splice(index, 0, source);
    return {
        folderId,
        pageFolderMap: Object.fromEntries(pages.map(page => [page.id, page === source && !parentPageUid ? folderId : page.folderId ?? null])),
        pageOrderMap: Object.fromEntries(order.map((page, index) => [page.id, index + 1]))
    };
}

export function buildPageTree(folders: PageFolder[], pages: ProjectPage[], keyword: string): PageTreeNode[] {
    const query = keyword.trim().toLocaleLowerCase();
    const folderIds = new Set(folders.map(folder => folder.id));
    const roots = new Map<string, ProjectPage[]>(), byFolder = new Map<string | null, ProjectPage[]>();
    for (const page of pages) if (!page.parentPageUid) roots.set(page.pageUid, []);
    for (const page of pages) {
        const siblings = page.parentPageUid && roots.get(page.parentPageUid);
        if (siblings) siblings.push(page);
        else {
            const folder = pageFolder(page, folderIds);
            if (!byFolder.has(folder)) byFolder.set(folder, []);
            byFolder.get(folder)!.push(page);
        }
    }
    const matches = (page: ProjectPage) => page.pageName.toLocaleLowerCase().includes(query);
    function children(parentId: string | null): PageTreeNode[] {
        const directories = folders.filter(folder => (folder.parentId || null) === parentId)
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name))
            .map(folder => ({ type: 'folder' as const, folder, children: children(folder.id) }))
            .filter(node => !query || node.folder.name.toLocaleLowerCase().includes(query) || node.children.length > 0);
        const documents = (byFolder.get(parentId) || [])
            .sort(sortPages)
            .map(page => ({
                type: 'page' as const,
                page,
                children: (roots.get(page.pageUid) || []).filter(child => matches(page) || matches(child))
                    .sort(sortPages).map(child => ({ type: 'page' as const, page: child, children: [] })),
            }))
            .filter(node => matches(node.page) || node.children.length > 0);
        return [...directories, ...documents];
    }
    return children(null);
}

export function pageOptions(nodes: PageTreeNode[], excludeUid?: string, prefix = ''): { value: string; label: string }[] {
    return nodes.flatMap(node => {
        if (node.type === 'folder') return pageOptions(node.children, excludeUid, prefix + node.folder.name + ' / ');
        const label = prefix + node.page.pageName;
        const children = pageOptions(node.children, excludeUid, label + ' / ');
        return node.page.pageUid === excludeUid ? children : [{ value: node.page.pageUid, label }, ...children];
    });
}

export const expandedFoldersKey = (projectId: string) => editorStorageKey('expandedFolders', ':' + projectId);

export function readExpandedFolders(projectId: string): Set<string> {
    try {
        const value: unknown = JSON.parse(readEditorStorage('expandedFolders', ':' + projectId) || '[]');
        return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
    } catch {
        return new Set();
    }
}
