import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import type { MediaTarget } from '../../../api/media';
import { modelCapabilities } from '../../../api/model-resources';
import { cancelModelingJob, confirmModelingJob, createModelingJob, getModelingJob, readModelingArtifact, refineModelingJob, saveModelingJob, uploadReferences, type ModelingJob } from './api';

type Busy = '' | 'create' | 'refresh' | 'confirm' | 'refine' | 'cancel' | 'save' | 'download';
interface PendingCreate { requestId: string; prompt: string; name: string; files: File[]; attachmentIds?: string[] }
interface StoredCreate { requestId: string; prompt: string; name: string; attachmentIds: string[] }
const active = (job: ModelingJob | null) => Boolean(job && ['planning', 'queued', 'running', 'rendering', 'verifying', 'saving'].includes(job.status));
const observing = (job: ModelingJob | null) => active(job) || job?.status === 'awaiting_confirmation';
const safeStorage = {
    get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* 当前对话框仍可使用。 */ } },
    remove(key: string) { try { localStorage.removeItem(key); } catch { /* 存储不可用不影响当前任务。 */ } }
};
const pendingStorage = {
    read(key: string): StoredCreate | null {
        try {
            const raw = sessionStorage.getItem(key); if (!raw) return null;
            const value: Partial<StoredCreate> = JSON.parse(raw);
            return typeof value.requestId === 'string' && typeof value.prompt === 'string' && typeof value.name === 'string' && Array.isArray(value.attachmentIds) && value.attachmentIds.every(item => typeof item === 'string') ? value as StoredCreate : null;
        } catch { return null; }
    },
    write(key: string, value: StoredCreate) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* 存储不可用时仍可在当前窗口重试。 */ } },
    remove(key: string) { try { sessionStorage.removeItem(key); } catch { /* 当前窗口仍可继续使用。 */ } }
};

export function useModeling(target: MediaTarget, principal: string, guard: () => void, imported: (modelId: string) => void) {
    const [prompt, setPrompt] = useState(''), [name, setName] = useState(''), [refinement, setRefinement] = useState(''), [files, setFiles] = useState<File[]>([]);
    const [job, setJob] = useState<ModelingJob | null>(null), [busy, setBusy] = useState<Busy>(''), [restoring, setRestoring] = useState(true);
    const [error, setError] = useState(''), [preview, setPreview] = useState(''), [previewError, setPreviewError] = useState(''), [uncertain, setUncertain] = useState(false), [pendingCount, setPendingCount] = useState(0);
    const mounted = useRef(false), pending = useRef<AbortController | null>(null), polling = useRef<AbortController | null>(null), draft = useRef<PendingCreate | null>(null);
    const guardRef = useRef(guard), importedRef = useRef(imported); guardRef.current = guard; importedRef.current = imported;
    const scopeId = target.scope === 'project' ? target.projectId : undefined;
    const key = 'glrich-ai-modeling-job:v2:' + encodeURIComponent(principal) + ':' + encodeURIComponent(scopeId || '__public__');
    const legacyKey = 'glrich-ai-modeling-job:' + (scopeId || '__public__');
    const pendingKey = 'glrich-ai-modeling-pending:v2:' + encodeURIComponent(principal) + ':' + encodeURIComponent(scopeId || '__public__');
    const sameTarget = (value: ModelingJob) => (value.projectId || undefined) === scopeId;
    const accept = (value: ModelingJob) => {
        if (!sameTarget(value)) throw Error('任务所属资源范围与当前页面不一致');
        const savedId = value.status === 'saved' ? value.savedModelId?.trim() : undefined;
        if (value.status === 'saved' && !savedId) throw Error('尚未确认入库结果，请刷新任务状态');
        safeStorage.set(key, value.id); setJob(value);
        if (savedId) importedRef.current(savedId);
    };
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; pending.current?.abort(); polling.current?.abort(); }; }, []);
    useEffect(() => {
        const controller = new AbortController(), pendingDraft = pendingStorage.read(pendingKey);
        if (pendingDraft) {
            draft.current = { ...pendingDraft, files: [] }; setPrompt(pendingDraft.prompt); setName(pendingDraft.name);
            setPendingCount(pendingDraft.attachmentIds.length); setUncertain(true); setRestoring(false); return () => controller.abort();
        }
        const scoped = safeStorage.get(key), id = scoped || safeStorage.get(legacyKey);
        if (!id) { setRestoring(false); return () => controller.abort(); }
        void (async () => {
            try {
                guardRef.current(); const value = await getModelingJob(id, controller.signal); controller.signal.throwIfAborted(); guardRef.current();
                if (!sameTarget(value)) throw Error('任务所属资源范围与当前页面不一致');
                accept(value); setPrompt(value.prompt || ''); setName(value.name || value.plan?.name || '');
                if (!scoped && safeStorage.get(key) === id && safeStorage.get(legacyKey) === id) safeStorage.remove(legacyKey);
            } catch (reason) {
                if (!controller.signal.aborted && mounted.current && safeStorage.get(key)) setError(reason instanceof Error ? '恢复任务失败：' + reason.message : '恢复任务失败');
            } finally { if (!controller.signal.aborted && mounted.current) setRestoring(false); }
        })();
        return () => controller.abort();
    }, [key, legacyKey, pendingKey]);
    useEffect(() => {
        if (restoring || busy || !job || !observing(job)) return;
        const controller = new AbortController(); polling.current = controller; let timer = 0;
        const poll = async () => {
            try {
                guardRef.current(); const value = await getModelingJob(job.id, controller.signal); controller.signal.throwIfAborted(); guardRef.current();
                if (!mounted.current) return;
                accept(value); setError('');
                if (observing(value)) timer = window.setTimeout(() => { void poll(); }, 2000);
            } catch (reason) {
                if (!controller.signal.aborted && mounted.current) setError((reason instanceof Error ? reason.message : '读取任务失败') + '，请手动刷新状态');
            }
        };
        void poll();
        return () => { controller.abort(); window.clearTimeout(timer); if (polling.current === controller) polling.current = null; };
    }, [job?.id, job?.status, restoring, busy]);
    useEffect(() => {
        if (!job || !['ready_to_save', 'saved'].includes(job.status) || !job.artifacts?.previewUrl) { setPreview(''); setPreviewError(''); return; }
        const controller = new AbortController(); let url = ''; setPreview(''); setPreviewError('');
        void (async () => {
            try {
                guardRef.current(); const blob = await readModelingArtifact(job.id, 'preview', controller.signal); controller.signal.throwIfAborted(); guardRef.current();
                if (!mounted.current) return;
                url = URL.createObjectURL(blob); setPreview(url); setPreviewError('');
            } catch (reason) { if (!controller.signal.aborted && mounted.current) setPreviewError(reason instanceof Error ? reason.message : '预览加载失败'); }
        })();
        return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
    }, [job?.id, job?.iteration, job?.status, job?.artifacts?.previewUrl]);
    const run = async (kind: Busy, operation: (signal: AbortSignal, ensure: () => void) => Promise<void>) => {
        if (pending.current || restoring) return;
        polling.current?.abort(); const controller = new AbortController(); pending.current = controller; setBusy(kind); setError('');
        const ensure = () => { controller.signal.throwIfAborted(); if (!mounted.current || pending.current !== controller) throw Error('任务所属页面已变化'); guardRef.current(); };
        try { ensure(); await operation(controller.signal, ensure); ensure(); }
        catch (reason) { if (mounted.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : '操作失败'); }
        finally { if (pending.current === controller) { pending.current = null; if (mounted.current) setBusy(''); } }
    };
    const create = () => {
        if (!prompt.trim() || busy || restoring) return;
        if (!draft.current) draft.current = { requestId: crypto.randomUUID(), prompt: prompt.trim(), name: name.trim(), files: [...files] };
        const current = draft.current;
        void run('create', async (signal, ensure) => {
            if (!current.attachmentIds) { current.attachmentIds = await uploadReferences(current.files, target, signal); ensure(); }
            pendingStorage.write(pendingKey, { requestId: current.requestId, prompt: current.prompt, name: current.name, attachmentIds: current.attachmentIds });
            setPendingCount(current.attachmentIds.length);
            try {
                const value = await createModelingJob(target, { clientRequestId: current.requestId, prompt: current.prompt, name: current.name || undefined, attachmentIds: current.attachmentIds }, signal);
                ensure(); accept(value); pendingStorage.remove(pendingKey); setPendingCount(0); setName(value.name || current.name); setUncertain(false); draft.current = null;
            } catch (reason) {
                if (mounted.current && !signal.aborted) {
                    const unknown = !(reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && reason.status !== 409);
                    if (!unknown) { pendingStorage.remove(pendingKey); setPendingCount(0); }
                    setUncertain(unknown);
                }
                throw reason;
            }
        });
    };
    const refresh = () => job && void run('refresh', async (signal, ensure) => { const value = await getModelingJob(job.id, signal); ensure(); accept(value); });
    const confirm = () => job && void run('confirm', async (signal, ensure) => { const value = await confirmModelingJob(job, signal); ensure(); accept(value); });
    const refine = () => job && refinement.trim() && void run('refine', async (signal, ensure) => {
        const value = await refineModelingJob(job.id, refinement.trim(), signal); ensure(); accept(value); setRefinement('');
    });
    const cancel = () => job && void run('cancel', async (signal, ensure) => { const value = await cancelModelingJob(job.id, signal); ensure(); accept(value); });
    const save = () => job && void run('save', async (signal, ensure) => {
        const destination = await modelCapabilities(target, signal); ensure(); if (!destination.canWrite) throw Error('没有目标模型库的写入权限');
        const result = await saveModelingJob(job.id, name.trim() || job.plan?.name || job.name || 'AI建模模型', signal); ensure();
        const stage = target.scope === 'public' ? '已保存到公共资源' : '已保存到当前项目';
        accept({ ...job, status: 'saved', stage, progress: 100, savedModelId: result.model?.id });
    });
    const download = () => job && void run('download', async (signal, ensure) => {
        const blob = await readModelingArtifact(job.id, 'download', signal); ensure(); const url = URL.createObjectURL(blob);
        try { const link = document.createElement('a'); link.href = url; link.download = (name.trim() || job.name || 'ai-model') + '.glb'; link.click(); }
        finally { URL.revokeObjectURL(url); }
    });
    const startNew = (clearInputs = true) => {
        safeStorage.remove(key); pendingStorage.remove(pendingKey); setJob(null); setError(''); setRefinement(''); setUncertain(false); setPendingCount(0); draft.current = null;
        if (clearInputs) { setPrompt(''); setName(''); setFiles([]); }
    };
    const edit = () => { if (!uncertain) draft.current = null; };
    return { prompt, setPrompt, name, setName, refinement, setRefinement, files, setFiles, job, busy, restoring, error, setError, preview, previewError, uncertain, pendingCount, active: active(job), create, refresh, confirm, refine, cancel, save, download, startNew, edit };
}
