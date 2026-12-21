import { requestData } from '../../../api/client';
import type { MediaTarget } from '../../../api/media';

export type ModelingStatus = 'planning' | 'awaiting_confirmation' | 'queued' | 'running' | 'rendering' | 'verifying' | 'ready_to_save' | 'saving' | 'saved' | 'failed' | 'canceled';
export interface ModelingJob {
    id: string; projectId?: string | null; name?: string | null; prompt: string; status: ModelingStatus; stage?: string; progress: number; iteration: number;
    plan?: { name?: string; description?: string } | null; planSummary?: string | null; planHash?: string | null;
    artifacts?: { previewUrl?: string; modelUrl?: string } | null;
    metrics?: { vertices?: number; triangles?: number; materials?: number; fileSize?: number } | null;
    errorMessage?: string | null; savedModelId?: string | null;
}
interface Attachment { id: string; status: string; parseError?: string }
const root = '/w3d-api/ai-modeling/jobs';
const jobPath = (id: string) => root + '/' + encodeURIComponent(id);
const native = (signal: AbortSignal) => ({ baseURL: '', signal, timeout: 0 });

function wait(ms: number, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        const finish = () => { signal.removeEventListener('abort', abort); resolve(); };
        const timer = window.setTimeout(finish, ms);
        const abort = () => { window.clearTimeout(timer); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true });
    });
}

export async function uploadReferences(files: File[], target: MediaTarget, signal: AbortSignal) {
    if (!files.length) return [];
    const body = new FormData(); files.forEach(file => body.append('files', file));
    if (target.scope === 'project' && target.projectId) body.append('projectId', target.projectId);
    const result = await requestData<{ items: Attachment[] }>('/agent/attachments', { method: 'POST', data: body, signal, timeout: 0 });
    const items = result.items;
    if (!Array.isArray(items) || items.length !== files.length) throw Error('参考图片上传结果不完整');
    for (let index = 0; index < items.length; index++) {
        const deadline = Date.now() + 30000;
        while (items[index].status !== 'READY') {
            if (items[index].status === 'FAILED' || Date.now() >= deadline) throw Error(items[index].parseError || '参考图片未完成处理，请重试');
            await wait(500, signal);
            items[index] = await requestData<Attachment>('/agent/attachments/' + encodeURIComponent(items[index].id), { signal, timeout: 0 });
        }
    }
    return items.map(item => item.id);
}

export function createModelingJob(target: MediaTarget, input: { clientRequestId: string; prompt: string; name?: string; attachmentIds: string[] }, signal: AbortSignal) {
    if (target.scope === 'project' && !target.projectId) throw Error('请选择目标项目');
    return requestData<ModelingJob>(root, { ...native(signal), method: 'POST', data: { ...input, ...(target.scope === 'project' ? { projectId: target.projectId } : {}) } });
}
export const getModelingJob = (id: string, signal: AbortSignal) => requestData<ModelingJob>(jobPath(id), native(signal));
export const confirmModelingJob = (job: ModelingJob, signal: AbortSignal) => requestData<ModelingJob>(jobPath(job.id) + '/confirm', { ...native(signal), method: 'POST', data: { planHash: job.planHash || undefined } });
export const refineModelingJob = (id: string, prompt: string, signal: AbortSignal) => requestData<ModelingJob>(jobPath(id) + '/refine', { ...native(signal), method: 'POST', data: { prompt } });
export const cancelModelingJob = (id: string, signal: AbortSignal) => requestData<ModelingJob>(jobPath(id) + '/cancel', { ...native(signal), method: 'POST' });
export const saveModelingJob = (id: string, name: string, signal: AbortSignal) => requestData<{ model: { id?: string } }>(jobPath(id) + '/save', { ...native(signal), method: 'POST', data: { name } });
export const readModelingArtifact = (id: string, kind: 'preview' | 'download', signal: AbortSignal) => requestData<Blob>(jobPath(id) + '/' + kind, { ...native(signal), responseType: 'blob' });
