import { createEmptyDocument, locateComponents, readDocument, record, walkComponents, type ScreenDocument } from '@w3d/screen-core';
import type { Project, ProjectPage } from '../../../api/projects';
import { buildPageTree, type PageTreeNode } from '../pages/tree';

export interface OverviewEntry {
    page: ProjectPage;
    width: number;
    height: number;
    resolve: () => OverviewPage;
}
export interface OverviewPage {
    page: ProjectPage;
    document: ScreenDocument;
    width: number;
    height: number;
    capture: boolean;
}

export interface OverviewGroup { key: string; labels: string[]; pages: OverviewEntry[] }
export interface OverviewThumbnail { content: string; width: number; height: number; sourceWidth: number; sourceHeight: number; image: Blob }

const activeMedia = new Set(['Iframe', 'Video', 'FlvPlayer', 'VideoWall', 'CameraBrowser']);

function overviewEntry(page: ProjectPage, project: Project): OverviewEntry {
    const defaults = { width: page.width || project.defaultWidth || 1920, height: page.height || project.defaultHeight || 1080 };
    let resolved: OverviewPage | undefined;
    return { page, ...defaults, resolve: () => resolved ??= overviewPage(page, defaults) };
}

function overviewPage(page: ProjectPage, defaults: { width: number; height: number }): OverviewPage {
    let document: ScreenDocument;
    try { document = readDocument(page.contentJson || '{}', defaults); }
    catch { document = createEmptyDocument(defaults); }
    const width = Math.max(1, Math.round(Number(document.editCanvasConfig.width) || defaults.width));
    const height = Math.max(1, Math.round(Number(document.editCanvasConfig.height) || defaults.height));
    const capture = width * height <= 8_500_000 && document.componentList.length > 0 && ![...walkComponents(document.componentList)].some(component => {
        const key = String(component.key || component.chartConfig?.key || '');
        return activeMedia.has(key) || key.startsWith('CustomComponent_');
    });
    return { page, document, width, height, capture };
}

export function overviewGroups(project: Project): OverviewGroup[] {
    const groups: OverviewGroup[] = [];
    const visit = (nodes: PageTreeNode[], key: string, labels: string[]) => {
        const pages = nodes.flatMap(node => node.type === 'page' ? [overviewEntry(node.page, project)] : []);
        if (pages.length) groups.push({ key, labels, pages });
        for (const node of nodes) {
            if (node.type === 'folder') visit(node.children, node.folder.id, [...labels, node.folder.name]);
            else if (node.children.length) visit(node.children, 'page:' + node.page.pageUid, [...labels, node.page.pageName]);
        }
    };
    visit(buildPageTree(project.pageFolders || [], project.pages || [], ''), 'root:', []);
    return groups;
}

export function currentThumbnail(entry: OverviewEntry, thumbnail?: OverviewThumbnail) {
    return thumbnail?.content === (entry.page.contentJson || '') && thumbnail.sourceWidth === entry.width && thumbnail.sourceHeight === entry.height ? thumbnail : undefined;
}

export function overviewShapes(document: ScreenDocument) {
    try {
        return locateComponents(document).filter(({ component, ancestors }) => !component.groupList &&
            ![...ancestors, component].some(item => record(item.status).hide || record(item.status).editorHide));
    } catch { return []; }
}
