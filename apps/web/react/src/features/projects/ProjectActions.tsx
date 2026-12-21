import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MoreHorizontal, Copy, Download, GitBranch, LayoutTemplate, Package, Pencil, Share2, Store, Trash2, Users } from 'lucide-react';
import { Button, Dialog, DialogContent, FormField, IconButton, Input, Menu, MenuContent,
    MenuItem, MenuSeparator, MenuTrigger, Select, Spinner } from '@w3d/ui';
import { createProject, deleteProject, renameProject, type Project } from '../../api/projects';
import { readToken } from '../../api/client';
import { ProjectCreateFields } from './creation/Fields';
import { projectCreateDraft, projectCreateOptions, type ProjectCreateDraft } from './creation/model';
import { projectMutationUncertain } from './mutation';
import { clearPending, readPending, savePending, type PendingCreate } from './pendingCreation';

export type ProjectDialogState = { mode: 'create' } | { mode: 'rename'; project: Project; returnFocus: HTMLButtonElement | null };

export function ProjectMenu({ project, onRename, onDelete, onCopy, copying, onExport, onPackage, exporting, onTemplate, onCommunity, onReleases, onShares, onCollaborators }: {
    project: Project; onRename: (trigger: HTMLButtonElement | null) => void; onDelete: () => void; onCopy: () => void; copying: boolean; onExport: () => void; onPackage?: (trigger: HTMLButtonElement | null) => void;
    exporting: boolean; onTemplate: () => void; onCommunity: () => void; onReleases: () => void; onShares: () => void; onCollaborators: () => void;
}) {
    const canPublish = Boolean(project.currentPublishedReleaseId) && ['OWNER', 'EDIT'].includes(project.currentUserPermission || '');
    const trigger = useRef<HTMLButtonElement>(null);
    return <Menu><MenuTrigger asChild><IconButton ref={trigger} label={project.projectName + '的更多操作'} variant="ghost"><MoreHorizontal size={17} /></IconButton></MenuTrigger>
        <MenuContent align="end">
            <MenuItem disabled={project.currentUserPermission !== 'OWNER'} onSelect={() => onRename(trigger.current)}><Pencil size={14} />重命名</MenuItem>
            <MenuItem disabled={copying || project.currentUserPermission !== 'OWNER'} onSelect={onCopy}><Copy size={14} />复制项目</MenuItem>
            <MenuItem disabled={exporting || !['OWNER', 'EDIT'].includes(project.currentUserPermission || '')} onSelect={onExport}><Download size={14} />导出项目</MenuItem>
            {onPackage && <MenuItem disabled={exporting || !['OWNER', 'EDIT'].includes(project.currentUserPermission || '')} onSelect={() => onPackage(trigger.current)}><Package size={14} />项目打包</MenuItem>}
            <MenuItem disabled={!canPublish} onSelect={onTemplate}><LayoutTemplate size={14} />设为模板</MenuItem>
            <MenuItem disabled={!canPublish} onSelect={onCommunity}><Store size={14} />提交到社区</MenuItem>
            <MenuItem disabled={!['OWNER', 'EDIT'].includes(project.currentUserPermission || '')} onSelect={onReleases}><GitBranch size={14} />版本管理</MenuItem>
            <MenuItem disabled={project.currentUserPermission !== 'OWNER'} onSelect={onShares}><Share2 size={14} />分享管理</MenuItem>
            <MenuItem disabled={project.currentUserPermission !== 'OWNER'} onSelect={onCollaborators}><Users size={14} />协作者管理</MenuItem>
            <MenuSeparator /><MenuItem danger disabled={project.currentUserPermission !== 'OWNER'} onSelect={onDelete}><Trash2 size={14} />删除项目</MenuItem>
        </MenuContent>
    </Menu>;
}

export function ProjectDialog({ state, actor, actorId, identityChanged, close, onComplete, onReview }: {
    state: ProjectDialogState; actor: string; actorId: string; identityChanged: boolean; close: () => void;
    onComplete: (project?: Pick<Project, 'id' | 'projectType'>) => void; onReview: () => void;
}) {
    const [saved] = useState(() => {
        try { return { pending: state.mode === 'create' && actorId ? readPending(actorId, 'create') : null, error: '' }; }
        catch (reason) { return { pending: null, error: reason instanceof Error ? reason.message : '无法读取待确认的项目操作' }; }
    });
    const [creation, setCreation] = useState<PendingCreate | null>(saved.pending);
    const [name, setName] = useState(state.mode === 'create' ? saved.pending?.name ?? '' : state.project.projectName);
    const [type, setType] = useState(saved.pending?.projectType ?? '2d');
    const [draft, setDraft] = useState(() => projectCreateDraft(saved.pending?.options));
    const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(Boolean(saved.pending));
    const [error, setError] = useState(saved.error);
    const active = useRef(false), pending = useRef(false), settled = useRef(false);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const titles = { create: '创建项目', rename: '重命名项目' };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (pending.current || settled.current) return;
        if (identityChanged || !actor || !actorId || readToken() !== actor) { setError('登录身份已变化，请切回原账号后重新操作'); return; }
        pending.current = true; setBusy(true); setError('');
        const unknown = () => { if (state.mode !== 'create') settled.current = true; setUncertain(true); setError(state.mode === 'create' ? '创建结果尚未确认，可继续确认同一次请求。' : '操作结果尚未确认，请刷新项目列表核对。'); };
        let sent = false;
        try {
            let request = creation;
            if (state.mode === 'create' && !request) {
                const projectName = name.trim();
                if (projectName.length < 2 || projectName.length > 100) throw new Error('项目名称长度须为 2–100 个字符');
                const options = projectCreateOptions(draft);
                request = savePending({ kind: 'create', actorId, requestId: crypto.randomUUID(), name: projectName, projectType: type, options });
                setCreation(request);
                if (request.name !== projectName || request.projectType !== type || JSON.stringify(request.options) !== JSON.stringify(options)) {
                    setName(request.name); setType(request.projectType); setDraft(projectCreateDraft(request.options)); setUncertain(true);
                    setError('存在另一条待确认的创建请求，请先确认该请求。'); return;
                }
            }
            sent = true;
            const receipt = state.mode === 'create' && request ? await createProject({ projectName: request.name, projectType: request.projectType, ...request.options }, request.requestId) :
                state.mode === 'rename' ? await renameProject(state.project, name.trim()) : null;
            if (!active.current) return;
            const created: Pick<Project, 'id' | 'projectType'> | undefined = state.mode === 'create' && request && receipt &&
                'id' in receipt && typeof receipt.id === 'string' && receipt.id.trim() ? {
                    id: receipt.id, projectType: receipt.projectType === '2d' || receipt.projectType === '3d'
                        ? receipt.projectType : request.projectType === '3d' ? '3d' : '2d'
                } : undefined;
            const confirmed = state.mode === 'create' ? Boolean(created) : Boolean(receipt && 'success' in receipt && receipt.success === true);
            if (!confirmed || readToken() !== actor) { unknown(); return; }
            if (request) clearPending(request);
            settled.current = true;
            onComplete(created); close();
        } catch (reason) {
            if (!active.current) return;
            if (!sent) setError(reason instanceof Error ? reason.message : '无法保存待确认记录');
            else if (readToken() !== actor || projectMutationUncertain(reason) || settled.current) unknown();
            else { if (state.mode === 'create') setUncertain(true); setError(reason instanceof Error ? reason.message : '操作失败'); }
        } finally { pending.current = false; if (active.current) setBusy(false); }
    };
    const discardCreation = () => {
        if (!creation) return;
        try { clearPending(creation); setCreation(null); setUncertain(false); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法清除待确认记录'); }
    };
    const requestClose = () => { if (!pending.current) close(); };
    const disabled = busy || uncertain || identityChanged;
    const updateDraft = (values: Partial<ProjectCreateDraft>) => setDraft(current => ({ ...current, ...values }));
    return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
        <DialogContent className={state.mode === 'create' ? 'project-create-dialog' : undefined} title={titles[state.mode]} description={state.mode === 'create' ? '设置项目类型、母版和首页。' : '修改项目名称。'}
            onCloseAutoFocus={event => { if (state.mode === 'rename' && state.returnFocus?.isConnected) { event.preventDefault(); state.returnFocus.focus(); } }}>
            <form onSubmit={submit}>
                <FormField label="项目名称">{props => <Input {...props} value={name} required minLength={state.mode === 'create' ? 2 : undefined} maxLength={100} disabled={disabled}
                    autoFocus onChange={event => setName(event.target.value)} />}</FormField>
                {state.mode === 'create' && <FormField label="项目类型">{props => <Select {...props} label="项目类型"
                    value={type} disabled={disabled} onValueChange={setType} options={[{ value: '2d', label: '二维可视化' }, { value: '3d', label: '三维场景' }]} />}</FormField>}
                {state.mode === 'create' && <ProjectCreateFields draft={draft} disabled={disabled} change={updateDraft} />}
                {identityChanged && <p role="status">登录状态已变化，请切回原账号后核对。</p>}
                {creation && <p role="status">此请求保存在本机。继续确认会复用原请求；清除记录前请先核对项目列表。</p>}
                {error && <p role="alert" className="form-error">{error}</p>}
                <div className="dialog-actions"><Button disabled={busy} onClick={requestClose}>取消</Button>
                    {creation && <Button type="button" disabled={busy || identityChanged} onClick={discardCreation}>清除待确认记录</Button>}
                    {uncertain && state.mode !== 'create' ? <Button variant="primary" disabled={identityChanged} onClick={() => { onReview(); close(); }}>刷新项目列表核对</Button> : <Button type="submit" variant="primary"
                        disabled={busy || identityChanged || !name.trim()}>{busy && <Spinner />}{state.mode === 'create' ? uncertain ? '继续确认创建' : '创建并进入编辑' : titles[state.mode]}</Button>}</div>
            </form>
        </DialogContent>
    </Dialog>;
}

type DeleteResult = { deleted: number; issues: { id: string; name: string; message: string }[] };

export function ProjectDeleteDialog({ projects, actor, close, finished }: {
    projects: Project[]; actor: string; close: () => void; finished: (deleted: number) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<DeleteResult | null>(null);
    const active = useRef(false), phase = useRef<'ready' | 'running' | 'finished'>('ready');
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (phase.current !== 'ready') return;
        phase.current = 'running';
        setBusy(true);
        const next: DeleteResult = { deleted: 0, issues: [] };
        let identityLost = false;
        try {
            for (const project of projects) {
                if (!active.current) return;
                const issue = (message: string) => next.issues.push({ id: project.id, name: project.projectName, message });
                identityLost ||= readToken() !== actor;
                if (identityLost || project.currentUserPermission !== 'OWNER') {
                    issue(identityLost ? '登录身份已变化，未执行' : '只有项目所有者可删除');
                    continue;
                }
                try {
                    const receipt = await deleteProject(project.id);
                    identityLost ||= readToken() !== actor;
                    if (!identityLost && receipt?.success === true) next.deleted++;
                    else issue('删除结果待核对');
                } catch (reason) {
                    identityLost ||= readToken() !== actor;
                    issue(identityLost || projectMutationUncertain(reason) ? '删除结果待核对' : reason instanceof Error ? reason.message : '删除失败');
                }
            }
            if (!active.current) return;
            setResult(next);
            if (!identityLost) finished(next.deleted);
            if (!next.issues.length) close();
        } finally {
            phase.current = 'finished';
            if (active.current) setBusy(false);
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && phase.current !== 'running') close(); }}>
        <DialogContent title={projects.length === 1 ? '删除项目' : '删除所选项目'} description="删除项目草稿及未引用版本。模板、社区作品和分享引用的发布快照可继续访问。">
            <form onSubmit={submit}>
                {result ? <>
                    <p role="status">已确认删除 {result.deleted} 个项目。以下 {result.issues.length} 个项目需要检查。</p>
                    <ul className="project-delete-list">{result.issues.map(issue => <li key={issue.id}><strong>{issue.name}</strong><span>{issue.message}</span></li>)}</ul>
                </> : <>
                    <p>确定删除以下 {projects.length} 个项目？</p>
                    <ul className="project-delete-list">{projects.map(project => <li key={project.id}>{project.projectName}</li>)}</ul>
                </>}
                <div className="dialog-actions">
                    <Button disabled={busy} onClick={close}>{result ? '返回项目列表' : '取消'}</Button>
                    {!result && <Button type="submit" variant="danger" disabled={busy || readToken() !== actor}>{busy && <Spinner />}确认删除</Button>}
                </div>
            </form>
        </DialogContent>
    </Dialog>;
}
