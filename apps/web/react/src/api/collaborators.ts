import { requestData } from './client';

export interface CollaboratorUser { id: string; name: string; extra?: string }
export type CollaboratorTarget = 'USER' | 'ROLE';
export type CollaboratorPermission = 'VIEW' | 'EDIT';
export interface ProjectCollaborator {
    id: string; projectId: string; targetType: 'USER' | 'ROLE' | 'DEPT' | 'REGION'; targetId: string; targetName: string;
    permissionType?: CollaboratorPermission | null; status?: number | null; roleGrantConfirmed?: boolean; remark?: string; invitedByName?: string; createTime?: string;
}

export async function fetchCollaboratorUsers(signal?: AbortSignal): Promise<CollaboratorUser[]> {
    const result = await requestData<{ users: CollaboratorUser[] }>('/project/collaborator/options', { params: { types: 'USER' }, signal });
    return result.users;
}

export const fetchCollaboratorOptions = (projectId: string, signal?: AbortSignal) =>
    requestData<{ users: CollaboratorUser[]; roles: CollaboratorUser[] }>('/project/collaborator/options', { params: { types: 'USER,ROLE', projectId }, signal });

export const fetchProjectCollaborators = (projectId: string, signal?: AbortSignal) =>
    requestData<ProjectCollaborator[]>('/project/collaborator/list', { params: { projectId }, signal });
export const addProjectCollaborators = (projectId: string, targetType: CollaboratorTarget, targetIds: string[], permissionType: CollaboratorPermission, remark: string) =>
    requestData('/project/collaborator/add', { method: 'POST', data: { projectId, targetType, targetIds, permissionType, remark, rejectExisting: true, ...(targetType === 'ROLE' ? { confirmRoleGrant: true } : {}) } });
export const setProjectCollaboratorPermission = (projectId: string, id: string, permissionType: CollaboratorPermission) =>
    requestData('/project/collaborator/updatePermission', { method: 'POST', params: { projectId, id, permissionType } });
export const setProjectCollaboratorStatus = (projectId: string, id: string, status: 0 | 1, confirmRoleGrant = false) =>
    requestData('/project/collaborator/updateStatus', { method: 'POST', params: { projectId, id, status, ...(confirmRoleGrant ? { confirmRoleGrant: 'true' } : {}) } });
export const removeProjectCollaborator = (projectId: string, id: string) =>
    requestData('/project/collaborator/remove', { method: 'POST', params: { projectId, id } });
