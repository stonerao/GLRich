import type { Project } from '../../api/projects';
import type { NavigateFunction } from 'react-router-dom';
import { desktopTabs, workspaceHref } from '../../desktop/tabs';

export function projectEditorUrl(project: Pick<Project, 'id' | 'projectType'>, pageUid?: string) {
    const id = encodeURIComponent(project.id);
    if (project.projectType === '3d') return '/glrich/w3d-editor/' + id;
    return '/glrich/chart/home/' + id + (pageUid ? '?' + new URLSearchParams({ pageUid }) : '');
}

export function openProjectEditor(navigate: NavigateFunction, project: Pick<Project, 'id' | 'projectType'>) {
    const path = projectEditorUrl(project);
    const desktop = desktopTabs();
    if (desktop) desktop.open(workspaceHref(path), '项目编辑器');
    else return navigate(path);
}
