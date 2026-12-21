import { readDocument } from '@w3d/screen-core';
import type { Project, ProjectPage } from '../../api/projects';
import type { ProjectReleasePage, ScreenRelease } from '../../api/w3d-releases';

export function releasedScreen(project: Project, requestedPage: string, release: ScreenRelease) {
    const { pages } = release;
    if (release.projectId !== project.id || pages.some(page => page.releaseId !== release.id || page.projectId !== project.id)) throw Error('发布版本不属于当前项目');
    if (!pages.length) throw Error('发布版本中没有页面');
    const matches = requestedPage ? pages.filter(page => [page.pageUid, page.sourcePageId, page.id].includes(requestedPage)) : [];
    if (matches.length > 1) throw Error('发布版本中的页面标识不唯一');
    const requested = requestedPage ? matches[0] : pages.find(page => Number(page.isHome) === 1) || pages[0];
    const current = requested?.parentPageUid ? pages.find(page => page.pageUid === requested.parentPageUid) : requested;
    if (!current) throw Error(requestedPage ? '该页面不在所选发布版本中' : '发布版本中没有页面');
    const normalize = (page: ProjectReleasePage): ProjectPage => ({ ...page, id: page.sourcePageId || page.pageUid });
    const document = readDocument(current.contentJson || '{}', { width: current.width, height: current.height });
    const page = { ...normalize(current), width: document.editCanvasConfig.width, height: document.editCanvasConfig.height };
    document.editCanvasConfig.projectName = current.pageName || project.projectName;
    document.editCanvasConfig.pageRole = current.pageRole || 'display';
    return { project: { ...project, pages: pages.map(normalize), pageFolders: release.pageFolders || [] }, page, document };
}
