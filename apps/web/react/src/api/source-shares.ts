import { requestData } from './client';

export type SourceShareKind = 'db' | 'file' | 'access';
export type SourceShareTargetType = 'USER' | 'ROLE';
export interface SourceShareTarget { id: string; name: string; detail: string }
export interface SourceShareTargets { users: SourceShareTarget[]; roles: SourceShareTarget[] }
export interface SourceShare {
    id: string; targetType: SourceShareTargetType; targetId: string; targetName: string;
    targetStatus: number; status: number; remark: string | null; createdAt: string;
}

const base = (kind: SourceShareKind, sourceId: string) => '/data-access/' + (kind === 'db' ? 'db-source/' : kind === 'file' ? 'file-source/' : 'access/') + encodeURIComponent(sourceId) + '/shares';
export const fetchSourceShares = (kind: SourceShareKind, sourceId: string, signal?: AbortSignal) =>
    requestData<SourceShare[]>(base(kind, sourceId), { signal });
export const fetchSourceShareTargets = (kind: SourceShareKind, sourceId: string, signal?: AbortSignal) =>
    requestData<SourceShareTargets>(base(kind, sourceId) + '/targets', { signal });
export const addSourceShare = (kind: SourceShareKind, sourceId: string, data: { targetType: SourceShareTargetType; targetId: string; remark: string }) =>
    requestData<{ id: string }>(base(kind, sourceId), { method: 'post', data });
export const setSourceShareStatus = (kind: SourceShareKind, sourceId: string, id: string, status: number) =>
    requestData(base(kind, sourceId) + '/' + encodeURIComponent(id), { method: 'patch', data: { status } });
export const removeSourceShare = (kind: SourceShareKind, sourceId: string, id: string) =>
    requestData(base(kind, sourceId) + '/' + encodeURIComponent(id), { method: 'delete' });
