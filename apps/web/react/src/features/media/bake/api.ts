export interface BakeMesh { name: string; faces: number; vertices: number; material_count?: number; uv_layer_count?: number; over_face_limit?: boolean }
export interface BakeAnalysis { success: boolean; error?: string; detail?: string; summary?: { mesh_count?: number; total_faces?: number; total_vertices?: number; over_face_limit_count?: number }; mesh_results?: BakeMesh[] }
export interface BakePreviewResult { success: boolean; message?: string; error?: string; preview_image_url?: string; summary?: Record<string, unknown> }
export interface BakeTaskResult { success?: boolean; error?: string; message?: string; preview_image_url?: string; model_download_url?: string; library_model_download_url?: string; library_model_error?: string; blend_download_url?: string; zip_download_url?: string; zip_missing_assets?: string[]; fbx_zip_dependencies?: 'complete' | 'incomplete'; texture_download_urls?: string[]; summary?: Record<string, unknown> }
export interface BakeTask { task_id: string; status: string; error?: string; progress?: { percent?: number; stage?: string; message?: string; current_mesh?: string }; result?: BakeTaskResult }

function serverTarget() {
    const configured = import.meta.env.VITE_SERVER_MODEL_TARGET || `${window.location.protocol}//${window.location.hostname}:8000`;
    return new URL(configured, window.location.href).href.replace(/\/+$/, '');
}
export function bakeOutputUrl(value?: string) {
    if (!value) return '';
    if (/^https?:\/\//i.test(value)) return value;
    const normalized = value.replace(/^\/server-model-outputs(?=\/)/, '/outputs').replace(/^\/server-model-api(?=\/)/, '/api');
    return serverTarget() + (normalized.startsWith('/') ? normalized : '/outputs/' + normalized);
}
async function json<T>(url: string, options: RequestInit = {}): Promise<T> {
    const response = await fetch(url, options);
    if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { detail?: string; message?: string; error?: string };
        throw Error(body.detail || body.message || body.error || `请求失败：${response.status}`);
    }
    return response.json() as Promise<T>;
}
const endpoint = (path: string) => serverTarget() + '/api' + path;
export const analyzeBakeModel = (body: FormData, signal: AbortSignal) => json<BakeAnalysis>(endpoint('/analyze'), { method: 'POST', body, signal });
export const renderBakePreview = (body: FormData, signal: AbortSignal) => json<BakePreviewResult>(endpoint('/render-preview'), { method: 'POST', body, signal });
export const createBakeTask = (body: FormData, signal: AbortSignal) => json<{ success: boolean; task_id: string; message?: string }>(endpoint('/tasks/upload'), { method: 'POST', body, signal });
export async function fetchBakeTask(id: string, signal: AbortSignal) {
    const result = await json<{ success: boolean; task: BakeTask }>(endpoint('/tasks/' + encodeURIComponent(id)), { signal });
    if (!result.success || !result.task) throw Error('烘焙任务读取失败');
    return result.task;
}
export async function cancelBakeTask(id: string, signal: AbortSignal) {
    const result = await json<{ success: boolean; task: BakeTask }>(endpoint('/tasks/' + encodeURIComponent(id) + '/cancel'), { method: 'POST', signal });
    if (!result.success || !result.task) throw Error('取消烘焙任务失败');
    return result.task;
}
export async function downloadBakeAsset(url: string, fallback: string, signal: AbortSignal) {
    const resolved = bakeOutputUrl(url), response = await fetch(resolved, { signal });
    if (!response.ok) throw Error(`下载任务产物失败：${response.status}`);
    const name = decodeURIComponent(new URL(resolved).pathname.split('/').pop() || fallback), blob = await response.blob();
    return new File([blob], name, { type: blob.type || 'application/octet-stream' });
}
