import { requestEnvelope, type ApiEnvelope } from './client';
import type { PageFolder } from './projects';

function readRevision(body: ApiEnvelope<unknown>, expectedRevision: number) {
    const data = body.data && typeof body.data === 'object' ? body.data as { draftRevision?: unknown } : undefined;
    const value = body.draftRevision ?? data?.draftRevision;
    if (value !== expectedRevision + 1) throw new Error('页面操作回执与提交版本不一致，请刷新列表确认结果');
    return value;
}
export async function createProjectPage(input: { projectId: string; pageName: string; description?: string; width: number; height: number; folderId?: string | null; pageRole?: 'display' | 'control'; isHome?: number; inheritProjectResponsive?: boolean; expectedRevision: number; parentPageUid?: string; lockSessionId?: string }, signal?: AbortSignal) {
    const body = await requestEnvelope<string>('/project/page/create', { method: 'POST', data: input, signal });
    if (!body.message) throw new Error('创建回执缺少页面标识，请刷新列表确认结果');
    return { pageUid: body.message, draftRevision: readRevision(body, input.expectedRevision) };
}
export async function updateProjectPage(input: { projectId: string; pageUid: string; pageName?: string; description?: string; width?: number; height?: number; folderId?: string | null; expectedRevision: number; lockSessionId?: string; defaultChildPageUid?: string }, signal?: AbortSignal) {
    const body = await requestEnvelope('/project/page/update', { method: 'POST', data: input, signal });
    return { draftRevision: readRevision(body, input.expectedRevision) };
}
export async function copyProjectPage(projectId: string, pageUid: string, expectedRevision: number, signal?: AbortSignal) {
    const body = await requestEnvelope<string>('/project/page/copy', { method: 'POST', params: { projectId, pageUid, expectedRevision }, signal });
    if (!body.data) throw new Error('复制回执缺少页面标识，请刷新列表确认结果');
    return { pageUid: body.data, draftRevision: readRevision(body, expectedRevision) };
}
export async function removeProjectPage(projectId: string, pageUid: string, expectedRevision: number, lockSessionId?: string, signal?: AbortSignal) {
    const body = await requestEnvelope('/project/page/delete', { method: 'POST', params: { projectId, pageUid, expectedRevision }, data: { lockSessionId }, signal });
    return { draftRevision: readRevision(body, expectedRevision) };
}
export async function setProjectHomePage(projectId: string, pageUid: string, expectedRevision: number, signal?: AbortSignal) {
    const body = await requestEnvelope('/project/page/setHome', { method: 'POST', data: { projectId, pageUid, expectedRevision }, signal });
    return { draftRevision: readRevision(body, expectedRevision) };
}
export async function saveProjectPageTree(input: { projectId: string; pageFolders: PageFolder[]; pageFolderMap: Record<string, string | null>; pageOrderMap?: Record<string, number>; expectedRevision: number }, signal?: AbortSignal) {
    const body = await requestEnvelope('/project/page/tree/save', { method: 'POST', data: input, signal });
    return { draftRevision: readRevision(body, input.expectedRevision) };
}
