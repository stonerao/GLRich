import { readToken, requestData } from '../../../api/client';
import { createSceneProjectSelection, type SceneProjectSource } from './source-model';

export interface SceneProjectRecord { id: string; name: string; projectType: string; draftRevision?: number; updatedAt?: string; config?: Record<string, unknown> }
export async function listSceneProjects(signal: AbortSignal) {
    return (await requestData<SceneProjectRecord[]>('/w3d-api/projects', { baseURL: '', signal })).filter(project => project.projectType === '3d');
}
export async function loadSceneProject(id: string, kind: SceneProjectSource['kind'], signal: AbortSignal) {
    const actor = readToken();
    const project = await requestData<SceneProjectRecord>('/w3d-api/projects/' + encodeURIComponent(id), { baseURL: '', signal });
    if (readToken() !== actor) throw new Error('登录身份已变化，请重新操作');
    if (project.projectType !== '3d') throw new Error('请选择三维项目');
    const release = kind === 'published' ? await requestData<{ id: string; versionName: string; configSnapshot: unknown }>('/project-release/current', { params: { projectId: id }, signal }) : undefined;
    return createSceneProjectSelection(project, release);
}
export async function copySceneProject(name: string, projectData: Record<string, unknown>, signal: AbortSignal) {
    return createSceneProjectSelection(await requestData<SceneProjectRecord>('/w3d-api/projects', { baseURL: '', method: 'POST', signal,
        data: { name, projectType: '3d', config: { w3dProjectData: { ...projectData, name } } } }));
}
