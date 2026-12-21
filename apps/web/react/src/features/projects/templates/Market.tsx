import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, Checkbox, EmptyState, Input, Select, Spinner, Tabs, TabsList, TabsTrigger } from '@w3d/ui';
import { fetchProjectTemplates, type ProjectTemplate, type ProjectTemplateDetail, type QueryProjectTemplateDTO } from '../../../api/project-templates';
import { useAuth } from '../../../app/auth';
import { readPendingCreation } from './pendingCreation';
import { useResource } from '../../data/useResource';
import { ProjectCover } from '../ProjectCover';
import { openProjectEditor } from '../routes';
import { TemplateProjectDialog } from './CreateDialog';
import { TemplateDetails } from './Details';
import { TemplateManage } from './Manage';
import { TemplatePreviewDialog } from './preview/Dialog';
import './styles.css';

export function TemplateMarket() {
    const auth = useAuth(), navigate = useNavigate(), [params, setParams] = useSearchParams();
    const [revision, refresh] = useState(0), detail = params.get('templateId') || '';
    const [preview, setPreview] = useState<{ id: string; snapshot?: ProjectTemplateDetail } | null>(null);
    const [managing, setManaging] = useState<{ template: ProjectTemplate; mode: 'edit' | 'toggle' | 'delete' } | null>(null);
    const [creating, setCreating] = useState<{ template?: ProjectTemplate } | null>(() => {
        try { return readPendingCreation(sessionStorage, auth.user!.id) ? {} : null; }
        catch { return {}; }
    });
    const source = params.get('source') === 'USER' ? 'USER' : 'BUILTIN';
    const page = Math.max(1, Math.floor(Number(params.get('page')) || 1)), size = [12, 24, 36].includes(Number(params.get('size'))) ? Number(params.get('size')) : 12;
    const query: QueryProjectTemplateDTO = { source, pageNum: page, pageSize: size, keyword: params.get('keyword') || undefined, projectType: params.get('type') || undefined, category: params.get('category') || undefined, scenario: source === 'BUILTIN' ? params.get('scenario') || undefined : undefined, visualStyle: source === 'BUILTIN' ? params.get('style') || undefined : undefined, includeDisabled: source === 'BUILTIN' && params.get('disabled') === '1' };
    const list = useResource(JSON.stringify([query, revision]), signal => fetchProjectTemplates(query, signal));
    const lastPage = Math.max(1, list.data?.pages || 1);
    useEffect(() => {
        if (!list.data || page <= lastPage) return;
        setParams(before => {
            const next = new URLSearchParams(before);
            if (lastPage === 1) next.delete('page');
            else next.set('page', String(lastPage));
            return next;
        }, { replace: true });
    }, [lastPage, list.data, page, setParams]);
    const update = (patch: Record<string, string | undefined>) => setParams(before => { const next = new URLSearchParams(before); for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); } return next; }, { replace: true });
    const setDetail = (id: string) => { if (detail !== id) update({ templateId: id || undefined }); };
    const reload = () => refresh(value => value + 1);
    const create = (template: ProjectTemplate) => { setDetail(''); setPreview(null); setCreating({ template }); };
    return <main className="workspace-list-page template-market" aria-label="模板市场">
        <Tabs value={source} onValueChange={value => { setParams(value === 'USER' ? { source: 'USER' } : {}); }}><TabsList aria-label="模板来源"><TabsTrigger value="BUILTIN">内置模板</TabsTrigger><TabsTrigger value="USER">用户模板</TabsTrigger></TabsList></Tabs>
        <div className="workspace-list-toolbar"><section className="template-market-toolbar workspace-list-filters" aria-label="模板筛选"><Input aria-label="搜索市场模板" placeholder="搜索模板名称或描述…" value={params.get('keyword') || ''} onChange={event => update({ keyword: event.target.value, page: undefined })} />
            <Select label="市场模板类型" value={query.projectType || 'all'} onValueChange={value => update({ type: value === 'all' ? undefined : value, page: undefined })} options={[{ value: 'all', label: '全部类型' }, { value: '2d', label: '二维可视化' }, { value: '3d', label: '三维场景' }]} />
            <Input aria-label="模板分类" placeholder="分类" value={query.category || ''} onChange={event => update({ category: event.target.value, page: undefined })} />
            {source === 'BUILTIN' && <><Input aria-label="使用场景" placeholder="使用场景" value={query.scenario || ''} onChange={event => update({ scenario: event.target.value, page: undefined })} /><Input aria-label="展示风格" placeholder="展示风格" value={query.visualStyle || ''} onChange={event => update({ style: event.target.value, page: undefined })} />{list.data?.canManageBuiltins && <label className="template-market-disabled"><Checkbox checked={query.includeDisabled} onCheckedChange={value => update({ disabled: value === true ? '1' : undefined, page: undefined })} />显示已停用</label>}</>}
            <Button onClick={() => setParams(source === 'USER' ? { source: 'USER' } : {})}>重置</Button><Button onClick={reload}>刷新</Button>
        </section><div className="workspace-list-actions"><Button variant="primary" onClick={() => setCreating({})}>从模板创建</Button></div></div>
        {list.loading ? <div className="list-loading"><Spinner showLabel label="读取模板市场" /></div> : list.error ? <EmptyState title="模板市场读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> : !list.data?.records.length ? <EmptyState title="没有匹配的模板" description="调整筛选条件，或将已发布工程设为模板。" /> : <section className="template-market-grid" aria-label="模板列表">{list.data.records.map(template => <article className="project-card template-market-card" key={template.id}>
            <ProjectCover project={{ projectName: template.templateName, projectType: template.projectType === '3d' ? '3d' : '2d', coverImage: template.coverImage }} />
            <div className="template-market-body"><div className="template-market-badges"><Badge>{template.projectType === '3d' ? '三维场景' : '二维可视化'}</Badge>{template.visibility === 'PRIVATE' && <Badge>仅自己可见</Badge>}{template.status === 'DISABLED' && <Badge tone="warning">已停用</Badge>}</div><h3>{template.templateName}</h3><p className="muted">{template.templateDesc || '暂无模板描述'}</p><small className="muted">{template.category || '未分类'} · {template.creatorName || '未知作者'}</small>
                <div className="template-market-actions"><Button size="sm" onClick={() => setDetail(template.id)}>查看详情</Button><Button size="sm" onClick={() => setPreview({ id: template.id })}>预览模板</Button><Button size="sm" variant="primary" disabled={template.status !== 'ENABLED'} onClick={() => create(template)}>使用模板</Button>{template.canManage && <><Button size="sm" variant="ghost" onClick={() => setManaging({ template, mode: 'edit' })}>编辑信息</Button><Button size="sm" variant="ghost" onClick={() => setManaging({ template, mode: template.source === 'BUILTIN' ? 'toggle' : 'delete' })}>{template.source === 'BUILTIN' ? template.status === 'DISABLED' ? '启用' : '停用' : '删除'}</Button></>}</div>
            </div></article>)}</section>}
        <footer className="workspace-list-pagination"><span>共 {list.data?.total ?? 0} 个模板</span><div><Select label="市场每页条数" value={String(size)} onValueChange={value => update({ size: value, page: undefined })} options={[12, 24, 36].map(value => ({ value: String(value), label: value + ' 条 / 页' }))} /><Button size="sm" disabled={list.loading || page <= 1} onClick={() => update({ page: String(page - 1) })}>上一页</Button><span>{page} / {Math.max(1, list.data?.pages || 1)}</span><Button size="sm" disabled={list.loading || page >= (list.data?.pages || 1)} onClick={() => update({ page: String(page + 1) })}>下一页</Button></div></footer>
        {detail && !creating && !preview && !managing && <TemplateDetails key={detail} templateId={detail} close={() => setDetail('')} create={create} preview={snapshot => { setDetail(''); setPreview({ id: snapshot.id, snapshot }); }} />}
        {preview && <TemplatePreviewDialog key={preview.id} templateId={preview.id} snapshot={preview.snapshot} close={() => setPreview(null)} create={create} />}
        {managing && <TemplateManage key={managing.template.id + managing.mode} {...managing} close={() => setManaging(null)} changed={reload} />}
        {creating && <TemplateProjectDialog key={creating.template?.id || 'choose'} initialTemplate={creating.template} close={() => setCreating(null)} created={async result => { reload(); await openProjectEditor(navigate, { id: result.projectId, projectType: result.projectType === '3d' ? '3d' : '2d' }); }} />}
    </main>;
}
