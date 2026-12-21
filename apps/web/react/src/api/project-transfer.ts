import { ApiError, readToken, requestData } from './client';

export type LegacyProjectType = 'auto' | '2d' | '3d';

export function importProjectFile(file: File, legacyType: LegacyProjectType, requestId: string) {
    const data = new FormData();
    data.append('file', file, file.name);
    if (legacyType !== 'auto') data.append('legacyType', legacyType);
    return requestData<unknown>('/project/idempotent/import-zip', { method: 'POST', headers: { 'Idempotency-Key': requestId }, data, timeout: 600000 });
}

export async function downloadProject(projectId: string) {
    const token = readToken(), query = new URLSearchParams({ id: projectId });
    const response = await fetch('/api/project/export?' + query, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const fields = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
        throw new ApiError(typeof fields.message === 'string' ? fields.message : '导出项目失败', response.status, fields);
    }
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('导出响应不是项目文件');
    const match = /filename\*=UTF-8''([^;]+)/i.exec(response.headers.get('content-disposition') || '');
    const blob = await response.blob();
    if (readToken() !== token) throw new Error('登录身份已变化，请切回原账号后重新导出');
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = match ? decodeURIComponent(match[1]) : 'project-export.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
