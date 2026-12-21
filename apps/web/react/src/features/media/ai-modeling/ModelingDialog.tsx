import { useState } from 'react';
import { Badge, Button, Dialog, DialogContent, FormField, Input, Textarea } from '@w3d/ui';
import type { MediaTarget } from '../../../api/media';
import { ModelingReferences, referenceError } from './References';
import { useModeling } from './useModeling';
import './style.css';

const labels: Record<string, string> = {
    planning: '正在生成建模方案', awaiting_confirmation: '等待确认建模方案', queued: '等待建模服务', running: '正在建模', rendering: '正在渲染预览',
    verifying: '正在验证模型', ready_to_save: '建模完成，可保存', saving: '正在保存', saved: '已保存', failed: '建模失败', canceled: '任务已取消'
};
const metric = (value?: number) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
const size = (value?: number) => typeof value === 'number' && value > 0 ? value >= 1048576 ? (value / 1048576).toFixed(1) + ' MB' : (value / 1024).toFixed(1) + ' KB' : '—';

export function ModelingDialog({ target, targetName, principal, guard, close, imported }: {
    target: MediaTarget; targetName: string; principal: string; guard(): void; close(): void; imported(modelId: string): void;
}) {
    const model = useModeling(target, principal, guard, imported), [confirm, setConfirm] = useState<'close' | 'discard' | ''>('');
    const { job, busy, restoring, uncertain } = model, terminal = job && ['failed', 'canceled'].includes(job.status), ready = job && ['ready_to_save', 'saved'].includes(job.status);
    const editable = !busy && !restoring && !uncertain && (!job || terminal), targetLabel = target.scope === 'public' ? '公共模型库' : targetName;
    const requestClose = () => { if (busy) return; if (uncertain) setConfirm('close'); else close(); };
    const add = (incoming: File[]) => {
        if (!editable || !incoming.length) return;
        const error = referenceError(model.files, incoming); if (error) { model.setError(error); return; }
        model.edit(); model.setFiles([...model.files, ...incoming]); model.setError('');
    };
    const progress = Math.max(0, Math.min(100, Number(job?.progress) || 0));
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title="AI 建模" description={'生成的模型由你确认后保存到' + targetLabel + '。'} className="modeling-dialog" onPointerDownOutside={event => event.preventDefault()}>
        <div className="modeling-layout"><section className="modeling-brief" aria-label="建模需求">
            <div className="modeling-heading"><div><span className="muted">保存目标</span><h3>{targetLabel}</h3></div><Badge tone={target.scope === 'public' ? 'warning' : 'accent'}>{target.scope === 'public' ? '公共' : '项目'}</Badge></div>
            <p className="muted">任务产物先保存在服务端，点击保存后才会进入模型库。提交后服务会自动开始处理。</p>
            <FormField label="建模需求">{props => <Textarea {...props} rows={6} maxLength={6000} disabled={!editable} value={model.prompt} placeholder="描述外形、结构、材质和用途，例如：生成一台灰色双开门配电柜。" onChange={event => { model.edit(); model.setPrompt(event.target.value); }} onPaste={event => {
                const incoming = Array.from(event.clipboardData.files); if (incoming.length) { event.preventDefault(); add(incoming); }
            }} />}</FormField>
            <FormField label="模型名称（可选）">{props => <Input {...props} maxLength={120} disabled={Boolean(busy) || restoring || uncertain || Boolean(job && !ready && !terminal)} value={model.name} onChange={event => { model.edit(); model.setName(event.target.value); }} />}</FormField>
            {(!job || terminal) && <ModelingReferences files={model.files} disabled={!editable} add={add} remove={index => { model.edit(); model.setFiles(model.files.filter((_, at) => at !== index)); }} />}
            {uncertain && <p role="alert" className="form-error">任务创建结果尚未确认，请先按原内容重试。关闭或放弃后无法确认服务端是否已经创建任务。</p>}
            {uncertain && model.pendingCount > 0 && <p className="muted">重试会复用已上传的 {model.pendingCount} 张参考图。</p>}
            {model.error && <p role="alert" className="form-error">{model.error}</p>}
        </section><section className="modeling-result" aria-label="建模结果">
            {restoring ? <p role="status">正在恢复建模任务…</p> : !job ? <div className="modeling-empty"><strong>描述要创建的模型</strong><p className="muted">可添加参考图片，完成后预览、下载或保存 GLB。</p></div> : <>
                <div className="modeling-heading"><div><span className="muted">任务状态</span><h3>{labels[job.status] || job.status}</h3></div><Badge tone={terminal ? 'danger' : ready ? 'success' : 'accent'}>{Math.round(progress)}%</Badge></div>
                <progress aria-label="建模进度" value={progress} max={100} /><p className="muted">{job.stage || '等待任务启动'}</p>
                {job.planSummary && <p>{job.planSummary}</p>}{job.errorMessage && <p role="alert" className="form-error">{job.errorMessage}</p>}
                {model.preview && <img className="modeling-preview" src={model.preview} alt="建模结果预览" />}{model.previewError && <p role="status" className="form-error">{model.previewError}</p>}
                {job.metrics && <dl className="modeling-metrics"><div><dt>顶点</dt><dd>{metric(job.metrics.vertices)}</dd></div><div><dt>三角面</dt><dd>{metric(job.metrics.triangles)}</dd></div><div><dt>材质</dt><dd>{metric(job.metrics.materials)}</dd></div><div><dt>文件</dt><dd>{size(job.metrics.fileSize)}</dd></div></dl>}
                {ready && <div className="modeling-refine"><Input aria-label="模型调整需求" maxLength={2000} value={model.refinement} disabled={Boolean(busy)} placeholder="例如：把柜门改成蓝色" onChange={event => model.setRefinement(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && model.refinement.trim()) { event.preventDefault(); model.refine(); } }} /><Button disabled={Boolean(busy) || !model.refinement.trim()} onClick={model.refine}>继续调整</Button></div>}
            </>}
        </section></div>
        <footer className="modeling-footer"><Button disabled={Boolean(busy)} onClick={requestClose}>关闭</Button><div>
            {job && <Button disabled={Boolean(busy)} onClick={model.refresh}>刷新状态</Button>}
            {ready && <Button disabled={Boolean(busy)} onClick={model.download}>{busy === 'download' ? '下载中…' : '下载 GLB'}</Button>}
            {model.active && <Button disabled={Boolean(busy)} variant="danger" onClick={model.cancel}>{busy === 'cancel' ? '取消中…' : '取消任务'}</Button>}
            {job?.status === 'awaiting_confirmation' && <Button disabled={Boolean(busy)} variant="primary" onClick={model.confirm}>确认并开始建模</Button>}
            {job?.status === 'ready_to_save' && <Button disabled={Boolean(busy)} variant="primary" onClick={model.save}>{busy === 'save' ? '保存中…' : '保存到' + targetLabel}</Button>}
            {(!job || terminal) && <Button disabled={Boolean(busy) || restoring || !model.prompt.trim()} variant="primary" onClick={model.create}>{busy === 'create' ? '提交中…' : uncertain ? '按原内容重试' : terminal ? '重新生成' : '开始建模'}</Button>}
            {job?.status === 'saved' && <Button disabled={Boolean(busy)} onClick={() => model.startNew()}>新建任务</Button>}
            {uncertain && <Button disabled={Boolean(busy)} onClick={() => setConfirm('discard')}>放弃重试</Button>}
        </div></footer>
    </DialogContent></Dialog>{confirm && <Dialog open onOpenChange={open => { if (!open) setConfirm(''); }}><DialogContent title={confirm === 'close' ? '关闭建模窗口' : '放弃本次重试'} description="服务端可能已经创建任务，放弃后重新提交可能产生重复任务。"><div className="dialog-actions"><Button onClick={() => setConfirm('')}>继续处理</Button><Button variant="danger" onClick={() => { const action = confirm; setConfirm(''); if (action === 'close') close(); else model.startNew(false); }}>{confirm === 'close' ? '仍然关闭' : '确认放弃'}</Button></div></DialogContent></Dialog>}</>;
}
