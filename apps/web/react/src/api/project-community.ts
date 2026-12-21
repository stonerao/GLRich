import { requestData } from './client';
import type { PageFolder, PageResult } from './projects';

export interface CommunityItem {
    id: string;
    projectId: string;
    releaseId: string;
    title: string;
    description?: string | null;
    coverImage?: string | null;
    projectType?: string;
    category?: string | null;
    tags?: string[] | null;
    status: 'ENABLED' | 'DISABLED';
    visibility: 'PUBLIC';
    createdBy: string;
    creatorName?: string | null;
    copyCount: number;
    viewCount: number;
    canManage?: boolean;
}

export interface CommunityPage {
    id: string;
    pageUid: string;
    pageName: string;
    contentJson?: string;
    description?: string | null;
    folderId?: string | null;
    sortOrder?: number;
    isHome?: number;
}

export interface CommunityDetail extends CommunityItem {
    versionNo?: number | null;
    versionName?: string | null;
    pageCount?: number;
    homePageUid?: string;
    pageFolders?: PageFolder[];
    pages?: CommunityPage[];
    projectData?: Record<string, unknown> | null;
}

export interface CommunityQuery { pageNum?: number; pageSize?: number; keyword?: string; projectType?: string; category?: string; tag?: string }
export interface CommunitySubmission { projectId: string; expectedReleaseId?: string; title: string; description?: string; coverImage?: string; category?: string; tags?: string[] }
export interface CommunityCopy { communityId: string; projectName: string; description?: string }

export const fetchCommunity = (params: CommunityQuery, signal?: AbortSignal) =>
    requestData<PageResult<CommunityItem>>('/project-community/list', { params, signal });
export const fetchCommunityDetail = (id: string, signal?: AbortSignal) =>
    requestData<CommunityDetail>('/project-community/detail', { params: { id }, signal });
export const submitCommunity = (data: CommunitySubmission) =>
    requestData<CommunityItem>('/project-community/submit', { method: 'POST', data });
export const copyCommunity = (data: CommunityCopy, requestId: string) =>
    requestData<{ projectId: string; projectType: string }>('/project-community/idempotent/copy', { method: 'POST', headers: { 'Idempotency-Key': requestId }, data, timeout: 600000 });
export const removeCommunity = (id: string) =>
    requestData<{ success: boolean }>('/project-community/delete', { method: 'POST', params: { id } });
