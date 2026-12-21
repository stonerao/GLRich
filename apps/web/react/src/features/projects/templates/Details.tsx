import { Badge, Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { fetchProjectTemplate, type ProjectTemplate, type ProjectTemplateDetail } from '../../../api/project-templates';
import { useResource } from '../../data/useResource';
import { ProjectCover } from '../ProjectCover';

export function TemplateDetails({ templateId, close, create, preview }: { templateId: string; close(): void; create(template: ProjectTemplate): void; preview(template: ProjectTemplateDetail): void }) {
    const detail = useResource(templateId, signal => fetchProjectTemplate(templateId, signal)), value = detail.data;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="template-detail-dialog" title="模板详情" description="模板内容来自固定发布版本。">
        {detail.loading ? <div className="list-loading"><Spinner label="读取模板详情" /></div> : detail.error || !value ? <EmptyState title="模板详情读取失败" description={detail.error} action={<Button onClick={detail.reload}>重试</Button>} /> : <>
            <div className="template-detail-grid"><div><ProjectCover project={{ projectName: value.templateName, projectType: value.projectType === '3d' ? '3d' : '2d', coverImage: value.coverImage }} /><h2>{value.templateName}</h2><p className="muted">{value.templateDesc || '暂无模板描述'}</p>
                <div className="template-market-badges"><Badge>{value.projectType === '3d' ? '三维场景' : '二维可视化'}</Badge><Badge>{value.source === 'BUILTIN' ? '内置模板' : '用户模板'}</Badge>{value.visibility === 'PRIVATE' && <Badge>仅自己可见</Badge>}{value.tags?.map((tag, index) => <Badge key={tag + index}>{tag}</Badge>)}</div>
                <dl className="template-detail-facts"><div><dt>发布版本</dt><dd>{value.versionName || value.versionNo || '—'}</dd></div><div><dt>页面数</dt><dd>{value.pageCount ?? 0}</dd></div><div><dt>作者</dt><dd>{value.creatorName || '—'}</dd></div><div><dt>分类</dt><dd>{value.category || '—'}</dd></div></dl>
                {!!value.dataFields?.length && <section><h3>数据字段</h3><table className="project-table"><thead><tr><th>名称</th><th>字段</th><th>单位</th></tr></thead><tbody>{value.dataFields.map((field, index) => <tr key={field.field + index}><td>{field.name}</td><td>{field.field}</td><td>{field.unit || '—'}</td></tr>)}</tbody></table></section>}
            </div><section className="template-detail-pages" aria-label="模板页面"><h3>页面清单</h3>{value.pages?.length ? <ol>{value.pages.map(page => <li key={page.pageUid}><span>{page.pageName}</span>{page.pageUid === value.homePageUid && <Badge>首页</Badge>}{page.description && <small>{page.description}</small>}</li>)}</ol> : <p className="muted">此模板包含三维场景。</p>}</section></div>
            <div className="dialog-actions"><Button onClick={close}>关闭</Button><Button onClick={() => preview(value)}>预览模板</Button><Button variant="primary" disabled={value.status !== 'ENABLED'} onClick={() => create(value)}>使用此模板</Button></div>
        </>}
    </DialogContent></Dialog>;
}
