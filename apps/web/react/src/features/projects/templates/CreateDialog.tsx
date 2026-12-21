import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { ApiError, readToken, requestData } from '../../../api/client';
import { createProjectFromTemplate, type CreateProjectFromTemplateResult, type ProjectTemplate } from '../../../api/project-templates';
import { useAuth } from '../../../app/auth';
import { clearPendingCreation, isDefiniteCreationFailure, readPendingCreation, savePendingCreation, type PendingTemplateCreation } from './pendingCreation';
import { TemplatePicker } from './Picker';
import './styles.css';

export function TemplateProjectDialog({ close, created, initialTemplate }: { close(): void; created(result: CreateProjectFromTemplateResult): void | Promise<void>; initialTemplate?: ProjectTemplate }) {
    const auth = useAuth(), actor = useRef({ id: auth.user!.id, token: readToken() });
    const [initial] = useState(() => {
        try { return { pending: readPendingCreation(sessionStorage, actor.current.id), error: '' }; }
        catch (reason) { return { pending: null, error: reason instanceof Error ? reason.message : '读取创建进度失败' }; }
    });
    const defaultName = initialTemplate ? (initialTemplate.templateName + '-副本').slice(0, 100) : '';
    const [pending, setPending] = useState(initial.pending), [selected, setSelected] = useState<ProjectTemplate | null>(initialTemplate || null);
    const [name, setName] = useState(initial.pending?.request.projectName ?? defaultName), [description, setDescription] = useState(initial.pending?.request.description ?? initialTemplate?.templateDesc ?? '');
    const [dataMode, setDataMode] = useState<'sample' | 'pending'>(initial.pending?.request.dataMode || 'sample');
    const [sceneStrategy, setSceneStrategy] = useState<'copy' | 'reference'>(initial.pending?.request.sceneStrategy || 'copy');
    const [busy, setBusy] = useState(false), [error, setError] = useState(initial.error), [receipt, setReceipt] = useState<CreateProjectFromTemplateResult | null>(null);
    const active = useRef(false), submitting = useRef(false), suggestedName = useRef(defaultName);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const locked = busy || Boolean(pending) || Boolean(receipt) || Boolean(initial.error);
    const choose = (template: ProjectTemplate) => {
        const suggestion = (template.templateName + '-副本').slice(0, 100);
        setName(value => !value || value === suggestedName.current ? suggestion : value);
        suggestedName.current = suggestion; setDescription(template.templateDesc || ''); setSelected(template); setError('');
    };
    const confirmActor = async () => {
        const user = await requestData<{ id: string }>('/user/current');
        if (user.id !== actor.current.id || readToken() !== actor.current.token) throw Error('登录身份已变化，请重新打开创建窗口');
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true; setBusy(true); setError('');
        let attempt: PendingTemplateCreation | null = null, submitted = false;
        try {
            await confirmActor(); if (!active.current) return;
            if (receipt) { await created(receipt); close(); return; }
            attempt = readPendingCreation(sessionStorage, actor.current.id) || {
                actorId: actor.current.id, templateName: selected!.templateName,
                request: { clientRequestId: crypto.randomUUID(), templateId: selected!.id, expectedReleaseId: selected!.releaseId, projectName: name.trim(), description: description.trim(), dataMode, sceneStrategy }
            };
            savePendingCreation(sessionStorage, attempt); setPending(attempt); submitted = true;
            const result = await createProjectFromTemplate({ ...attempt.request });
            if (!active.current) return;
            await confirmActor(); if (!active.current) return;
            clearPendingCreation(sessionStorage, attempt); setPending(null); setReceipt(result);
            try { await created(result); close(); }
            catch { setError('项目已创建，打开编辑器失败。可重新打开或从项目中枢进入。'); }
        } catch (reason) {
            if (!active.current) return;
            if (attempt && isDefiniteCreationFailure(reason instanceof ApiError ? { statusCode: reason.status } : reason)) { clearPendingCreation(sessionStorage, attempt); setPending(null); submitted = false; }
            setError(submitted ? '创建结果尚未确认，请保留原参数并继续确认创建结果。' : reason instanceof Error ? reason.message : '从模板创建失败');
        } finally {
            submitting.current = false; if (active.current) setBusy(false);
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}><DialogContent className="project-template-dialog" title="从模板创建项目" description="从固定发布版本复制页面、组件层级与导航配置。">
        <form onSubmit={submit}><div className="project-template-create-layout"><TemplatePicker selected={selected} disabled={locked} choose={choose} />
            <section className="project-template-create-fields" aria-label="模板项目配置"><h3>{pending?.templateName || selected?.templateName || '选择一个模板'}</h3>
                <FormField label="项目名称">{props => <Input {...props} value={name} disabled={locked} required maxLength={100} onChange={event => setName(event.target.value)} />}</FormField>
                <FormField label="项目说明">{props => <Input {...props} value={description} disabled={locked} maxLength={1000} onChange={event => setDescription(event.target.value)} />}</FormField>
                {(selected?.source === 'BUILTIN' || pending) && <FormField label="数据模式">{props => <Select {...props} label="数据模式" disabled={locked} value={dataMode} onValueChange={value => setDataMode(value as 'sample' | 'pending')} options={[{ value: 'sample', label: '预置示例数据' }, { value: 'pending', label: '待接入数据' }]} />}</FormField>}
                <FormField label="三维资源策略">{props => <Select {...props} label="三维资源策略" disabled={locked} value={sceneStrategy} onValueChange={value => setSceneStrategy(value as 'copy' | 'reference')} options={[{ value: 'copy', label: '复制为独立场景' }, { value: 'reference', label: '引用原场景' }]} />}</FormField>
                <p className="muted">复制策略会建立独立场景。引用策略按当前账号的资源权限校验。</p>
                {pending && <p role="status" className="muted">存在待确认的创建请求，继续确认将使用原参数恢复结果。</p>}
                {error && <p role="alert" className="form-error">{error}</p>}
            </section></div><div className="dialog-actions"><Button disabled={busy} onClick={close}>关闭</Button><Button type="submit" variant="primary" disabled={busy || Boolean(initial.error) || (!receipt && !pending && (!selected || !name.trim()))}>{busy && <Spinner />}{receipt ? '打开项目' : pending ? '继续确认创建结果' : '创建并打开'}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
