import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { modelCapabilities, uploadModelResource } from '../../../api/model-resources';
import type { MediaTarget } from '../../../api/media';
import { analyzeBakeModel, bakeOutputUrl, cancelBakeTask, createBakeTask, downloadBakeAsset, fetchBakeTask, renderBakePreview, type BakeAnalysis, type BakePreviewResult, type BakeTask } from './api';
import { addPreviewView, bakeForm, defaultLights, defaultParams, defaultSky, type BakeSettings } from './model';
import { BakePreview, type BakePreviewHandle } from './Preview';
import { BakeConfig } from './Config';
import './style.css';

type Busy = '' | 'analysis' | 'preview' | 'submit' | 'cancel' | 'import';
type PreviewReceipt = { signature: string; file: File; hdr: File | null; result: BakePreviewResult; screenshot: string };
const labels = ['上传模型', '分析配置', '渲染预览', '烘焙任务', '确认入库'];
const running = (task: BakeTask | null) => task && ['queued', 'running'].includes(task.status);
const statusText = (status: string) => ({ queued: '排队中', running: '处理中', completed: '已完成', failed: '失败', canceled: '已取消' } as Record<string, string>)[status] || status;

export function BakeDialog({ target, guard, close, imported }: { target: MediaTarget; guard(): void; close(): void; imported(scope: MediaTarget['scope']): void }) {
    const [step, setStep] = useState(1), [file, setFile] = useState<File | null>(null), [analysis, setAnalysis] = useState<BakeAnalysis | null>(null);
    const [settings, setSettings] = useState<BakeSettings>(() => ({ params: defaultParams(), lights: defaultLights(), sky: defaultSky(), overrideLights: false, hdr: null, meshes: [] }));
    const [preview, setPreview] = useState<PreviewReceipt | null>(null), [task, setTask] = useState<BakeTask | null>(null);
    const [name, setName] = useState(''), [scope, setScope] = useState<MediaTarget['scope']>('public'), [busy, setBusy] = useState<Busy>(''), [error, setError] = useState('');
    const [previewIssue, setPreviewIssue] = useState(''), [stats, setStats] = useState<{ meshCount: number; totalVertices: number; totalFaces: number } | null>(null);
    const [confirmClose, setConfirmClose] = useState(false), [pollRestart, restartPoll] = useState(0);
    const mounted = useRef(false), pending = useRef<AbortController | null>(null), polling = useRef<AbortController | null>(null), previewRef = useRef<BakePreviewHandle>(null), uploadId = useRef('');
    const currentGuard = useRef(guard); currentGuard.current = guard;
    const signature = JSON.stringify([file && [file.name, file.size, file.lastModified], settings.params, settings.meshes, settings.lights, settings.sky, settings.overrideLights, settings.hdr && [settings.hdr.name, settings.hdr.size, settings.hdr.lastModified]]);
    const latestInputs = useRef({ signature, file, hdr: settings.hdr }); latestInputs.current = { signature, file, hdr: settings.hdr };
    const currentPreview = preview?.signature === signature && preview.file === file && preview.hdr === settings.hdr ? preview : null;
    const previewUrl = bakeOutputUrl(task?.result?.preview_image_url || currentPreview?.result.preview_image_url), output = task?.result;
    const libraryUrl = output?.library_model_download_url || (settings.params.output_format === 'glb' ? output?.model_download_url : undefined);
    const previewLights = useMemo(() => settings.sky.enabled || !settings.overrideLights ? [] : settings.lights, [settings.sky.enabled, settings.overrideLights, settings.lights]);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; pending.current?.abort(); polling.current?.abort(); }; }, []);
    const run = async (kind: Busy, operation: (signal: AbortSignal, ensure: () => void) => Promise<void>) => {
        if (pending.current) return false;
        const controller = new AbortController(); pending.current = controller; setBusy(kind); setError('');
        const ensure = () => { controller.signal.throwIfAborted(); if (!mounted.current || pending.current !== controller) throw Error('操作所属页面已变化'); currentGuard.current(); };
        try { ensure(); await operation(controller.signal, ensure); ensure(); return true; }
        catch (reason) { if (mounted.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : '操作失败'); return false; }
        finally { if (pending.current === controller) { pending.current = null; if (mounted.current) setBusy(''); } }
    };
    const selectFile = (next: File | null) => {
        if (!next || pending.current) return;
        setFile(next); setName(next.name.replace(/\.[^/.]+$/, '')); setAnalysis(null); setPreview(null); setTask(null); setError(''); setPreviewIssue(''); uploadId.current = '';
        setSettings(current => ({ ...current, meshes: [] })); setStep(1);
        void run('analysis', async (signal, ensure) => {
            const form = new FormData(); form.append('file', next); form.append('max_face_count', String(settings.params.max_face_count));
            const result = await analyzeBakeModel(form, signal); ensure();
            if (!result.success) throw Error(result.detail || result.error || '模型分析失败');
            setAnalysis(result); setSettings(current => ({ ...current, meshes: (result.mesh_results || []).filter(mesh => !mesh.over_face_limit && mesh.faces <= current.params.max_face_count).map(mesh => mesh.name) })); setStep(2);
        });
    };
    const render = () => {
        if (!file) return;
        const sourceSignature = signature;
        void run('preview', async (signal, ensure) => {
            const form = bakeForm(file, settings), view = previewRef.current?.view() || null; addPreviewView(form, view);
            let screenshot = ''; try { screenshot = previewRef.current?.screenshot() || ''; } catch { /* 本地截图失败不影响服务端渲染。 */ }
            const result = await renderBakePreview(form, signal); ensure();
            if (sourceSignature !== latestInputs.current.signature || file !== latestInputs.current.file || settings.hdr !== latestInputs.current.hdr) throw Error('烘焙配置已变化，请重新生成预览');
            if (!result.success) throw Error(result.message || result.error || '渲染预览失败');
            setPreview({ signature: sourceSignature, file, hdr: settings.hdr, result, screenshot });
        });
    };
    const submit = () => {
        if (!file || !currentPreview) return;
        void run('submit', async (signal, ensure) => {
            const form = bakeForm(file, settings); form.append('library_glb', '1');
            const result = await createBakeTask(form, signal); ensure();
            if (!result.success || !result.task_id) throw Error(result.message || '烘焙任务创建失败');
            uploadId.current = ''; setTask({ task_id: result.task_id, status: 'queued' }); setStep(4);
        });
    };
    const taskId = task?.task_id;
    useEffect(() => {
        if (step !== 4 || !taskId) return;
        const controller = new AbortController(); polling.current = controller; let timer = 0;
        const poll = async () => {
            try {
                currentGuard.current(); const next = await fetchBakeTask(taskId, controller.signal); currentGuard.current();
                if (controller.signal.aborted || !mounted.current) return;
                setTask(next); setError('');
                if (!running(next)) return;
            } catch (reason) { if (controller.signal.aborted || !mounted.current) return; setError(reason instanceof Error ? reason.message : '读取任务失败'); }
            timer = window.setTimeout(() => { void poll(); }, 2000);
        };
        void poll();
        return () => { controller.abort(); window.clearTimeout(timer); if (polling.current === controller) polling.current = null; };
    }, [step, taskId, pollRestart]);
    const cancel = async () => {
        if (!taskId || pending.current) return;
        polling.current?.abort();
        const succeeded = await run('cancel', async (signal, ensure) => {
            let next = await cancelBakeTask(taskId, signal); ensure();
            if (next.status === 'completed') { next = await fetchBakeTask(taskId, signal); ensure(); }
            setTask(next);
        });
        if (!succeeded && mounted.current) restartPoll(value => value + 1);
    };
    const importResult = () => {
        if (!file || !libraryUrl || !previewUrl || !name.trim()) return;
        const destination: MediaTarget = { scope, projectId: scope === 'project' ? target.projectId : undefined }, value = name.trim();
        void run('import', async (signal, ensure) => {
            const capabilities = await modelCapabilities(destination, signal); ensure();
            if (!capabilities.canWrite) throw Error('没有目标模型库的写入权限');
            const model = await downloadBakeAsset(libraryUrl, value + '.glb', signal); ensure();
            const thumbnail = await downloadBakeAsset(previewUrl, value + '-thumbnail.png', signal); ensure();
            if (model.size > capabilities.maxFileSize) throw Error('模型文件超过目标模型库上传限制');
            if (thumbnail.size > capabilities.maxThumbnailSize) throw Error('渲染图超过目标模型库缩略图限制');
            if (/\.glb$/i.test(model.name) && !uploadId.current) uploadId.current = crypto.randomUUID();
            await uploadModelResource(destination, model, value, uploadId.current || undefined, { thumbnail, metadata: { originalFileName: file.name, sourceTaskId: taskId, sourceType: 'bake-task' }, signal }); ensure();
            imported(scope); close();
        });
    };
    const requestClose = () => { if (busy) return; if (running(task)) setConfirmClose(true); else close(); };
    const progress = Math.max(0, Math.min(100, Number(task?.progress?.percent) || 0));
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title="模型烘焙" description="分析模型、调整参数、预览并将烘焙结果入库。" className="bake-dialog" onPointerDownOutside={event => event.preventDefault()}>
        <ol className="bake-steps">{labels.map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}</ol>
        <div className="bake-layout"><aside className="bake-local"><div><h3>本地预览</h3><p className="muted">调整视角后可生成服务端渲染图。</p></div>
            <BakePreview ref={previewRef} file={file} lights={previewLights} ambient={settings.params.ambient_intensity} ao={settings.params.ao_strength} sky={settings.sky} hdr={settings.hdr} meshes={settings.meshes} onStats={setStats} onError={setPreviewIssue} />
            <p className="muted">{file?.name || '未选择模型'}{stats ? ` · Mesh ${stats.meshCount} · 面数 ${stats.totalFaces.toLocaleString()}` : ''}</p>{previewIssue && <p className="form-error" role="status">{previewIssue}</p>}
        </aside><section className="bake-panel" aria-label={labels[step - 1]}>
            {step === 1 && <><h3>上传模型</h3><p className="muted">选择文件后开始分析。支持 BLEND、OBJ、FBX、GLB、GLTF。</p><FormField label="选择模型文件">{props => <Input {...props} type="file" accept=".blend,.obj,.fbx,.glb,.gltf" disabled={Boolean(busy)} onChange={event => { const selected = event.target.files?.[0] || null; event.target.value = ''; selectFile(selected); }} />}</FormField>{file && <p>{file.name}</p>}{busy === 'analysis' && <Spinner label="正在分析模型" />}</>}
            {step === 2 && analysis && <BakeConfig analysis={analysis} settings={settings} change={setSettings} />}
            {step === 3 && <><h3>渲染预览</h3><p className="muted">确认本地视角后，使用当前配置生成 Blender 渲染图。</p><Button variant="primary" disabled={Boolean(busy)} onClick={render}>{busy === 'preview' ? '正在渲染…' : '生成渲染预览'}</Button>
                <div className="bake-compare"><div><strong>本地预览</strong>{currentPreview?.screenshot ? <img src={currentPreview.screenshot} alt="本地预览截图" /> : <p className="muted">等待预览截图</p>}</div><div><strong>Blender 渲染图</strong>{currentPreview?.result.preview_image_url ? <img src={bakeOutputUrl(currentPreview.result.preview_image_url)} alt="Blender 渲染图" /> : <p className="muted">等待服务端渲染</p>}</div></div></>}
            {step === 4 && <><h3>烘焙任务</h3><p>任务 ID：{task?.task_id}</p><p>状态：{task ? statusText(task.status) : '准备中'} · {Math.round(progress)}%</p><progress aria-label="烘焙进度" value={progress} max={100} />
                {task?.progress?.message && <p>{task.progress.message}</p>}{task?.progress?.current_mesh && <p className="muted">当前 Mesh：{task.progress.current_mesh}</p>}
                {(task?.error || output?.error) && <p role="alert" className="form-error">{task?.error || output?.error}</p>}
                {previewUrl && <img className="bake-task-image" src={previewUrl} alt="任务渲染图" />}
                {output && <div className="bake-actions">{([['下载模型', output.model_download_url], ['下载入库 GLB', settings.params.output_format !== 'glb' ? output.library_model_download_url : undefined], ['下载任务压缩包', output.zip_download_url], ['下载 Blender 工程', output.blend_download_url]] as const).map(([label, url]) => url && <Button asChild key={label}><a href={bakeOutputUrl(url)} target="_blank" rel="noopener noreferrer">{label}</a></Button>)}</div>}
                {output?.zip_download_url && output.fbx_zip_dependencies === 'complete' && <p className="muted">FBX 引用的贴图已随压缩包导出，请将模型和贴图保留在同一目录。</p>}
                {output?.zip_download_url && output.fbx_zip_dependencies !== 'complete' && settings.params.output_format !== 'glb' && !output.zip_missing_assets?.length && <p className="muted">压缩包可能不包含模型引用的全部外部文件。</p>}
                {Boolean(output?.zip_missing_assets?.length) && <p className="form-error">压缩包缺少 {output?.zip_missing_assets?.length} 个模型外部依赖：{output?.zip_missing_assets?.join('、')}</p>}
                <Button disabled={!running(task) || Boolean(busy)} onClick={() => { void cancel(); }}>{busy === 'cancel' ? '正在取消…' : '取消任务'}</Button></>}
            {step === 5 && <><h3>确认入库</h3><p className="muted">将输出模型与渲染图保存到所选模型库；服务端会再次检查写入权限。</p>
                <FormField label="模型名称">{props => <Input {...props} value={name} maxLength={100} disabled={Boolean(busy)} onChange={event => { setName(event.target.value); uploadId.current = ''; }} />}</FormField>
                <FormField label="入库范围">{props => <Select {...props} label="入库范围" value={scope} disabled={Boolean(busy)} options={[{ value: 'public', label: '公共模型库' }, ...(target.projectId ? [{ value: 'project', label: '当前项目模型库' }] : [])]} onValueChange={value => { setScope(value as MediaTarget['scope']); uploadId.current = ''; }} />}</FormField>
                <p className="muted">输出模型：{output?.model_download_url ? '已生成' : '缺失'} · 入库 GLB：{libraryUrl ? '已生成' : '缺失'} · 渲染图：{previewUrl ? '可用作缩略图' : '缺失'} · 贴图：{output?.texture_download_urls?.length || 0} 个</p>
                {previewUrl && <img className="bake-task-image" src={previewUrl} alt="模型入库缩略图" />}
                {settings.params.output_format !== 'glb' && <p className="muted">{libraryUrl ? '已同时生成可入库的 GLB；原格式产物仍可在任务页下载。' : '模型服务未生成可入库的 GLB；请更新模型服务，或使用 GLB 重新烘焙。'}</p>}
                {output?.library_model_error && <p className="form-error">入库 GLB 导出失败：{output.library_model_error}</p>}
                {settings.params.process_mode !== 'UV_ONLY' && settings.params.texture_output_mode === 'EXTERNAL' && !settings.params.texture_apply_to_model && <p className="muted">烘焙贴图未回写模型，入库只保存模型和缩略图；可在任务页下载贴图产物。</p>}</>}
            {error && <p role="alert" className="form-error">{error}</p>}
        </section></div>
        <div className="bake-footer"><Button disabled={Boolean(busy)} onClick={requestClose}>关闭</Button><div className="bake-actions"><Button disabled={step <= 1 || (step === 4 && Boolean(running(task))) || Boolean(busy)} onClick={() => setStep(value => value - 1)}>上一步</Button>
            {step === 1 ? <Button variant="primary" disabled={!analysis?.success || Boolean(busy)} onClick={() => setStep(2)}>进入配置</Button> :
                step === 2 ? <Button variant="primary" disabled={!settings.meshes.length || Boolean(busy)} onClick={() => setStep(3)}>进入预览</Button> :
                step === 3 ? <Button variant="primary" disabled={!currentPreview?.result.success || Boolean(busy)} onClick={submit}>{busy === 'submit' ? '正在提交…' : '开始烘焙'}</Button> :
                step === 4 ? <Button variant="primary" disabled={task?.status !== 'completed' || !output?.success || Boolean(busy)} onClick={() => setStep(5)}>进入入库</Button> :
                <Button variant="primary" disabled={!name.trim() || !libraryUrl || !previewUrl || Boolean(busy)} onClick={importResult}>{busy === 'import' ? '正在入库…' : '确认入库'}</Button>}</div></div>
    </DialogContent></Dialog>
    <Dialog open={confirmClose} onOpenChange={setConfirmClose}><DialogContent title="任务仍在运行" description="关闭窗口会停止查看进度，服务端任务继续执行。"><div className="dialog-actions"><Button onClick={() => setConfirmClose(false)}>继续查看</Button><Button variant="primary" onClick={close}>确认关闭</Button></div></DialogContent></Dialog></>;
}
