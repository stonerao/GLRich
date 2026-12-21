import type { Config, PersistProject } from '@w3d/editor-w3d-react/core';
import { readToken, requestData } from './client';

export interface W3DProjectRecord {
    id: string;
    name: string;
    projectType: string;
    draftRevision: number;
    updatedAt?: string | number | null;
    config: Config;
}
export const fetchW3DProject = (id: string, signal?: AbortSignal) =>
    requestData<W3DProjectRecord>('/w3d-api/projects/' + encodeURIComponent(id), { baseURL: '', signal });
export function createW3DPersistence(record: W3DProjectRecord, actor = readToken()): PersistProject {
    let current = record;
    return async ({ projectData, expectedRevision, signal }) => {
        if (!actor || readToken() !== actor) throw Error('登录身份已变化，请切回原账号后保存');
        const saved = await requestData<W3DProjectRecord>('/w3d-api/projects/' + encodeURIComponent(current.id), {
            method: 'PUT', baseURL: '', signal,
            headers: { Authorization: 'Bearer ' + actor },
            data: { expectedRevision, name: projectData.name, projectType: current.projectType || '3d', draftUpdatedAt: new Date().toISOString(),
                config: { ...current.config, w3dProjectData: projectData } }
        });
        if (readToken() !== actor) throw Error('登录身份已变化，请切回原账号核对保存结果');
        if (saved.id !== current.id || saved.draftRevision !== expectedRevision + 1) throw new Error('保存回执与本次提交不一致，请重新加载后确认结果');
        current = saved;
        return { draftRevision: saved.draftRevision, lastSavedAt: saved.updatedAt };
    };
}
