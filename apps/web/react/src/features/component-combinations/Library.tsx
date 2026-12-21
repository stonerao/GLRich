import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Dialog, DialogContent, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAction, useResource } from '../data/useResource';
import { assertActor } from '../organization/authority';
import { deleteCombination, fetchCombinations, publishCombination, type ComponentCombination } from './api';
import { CombinationDefinitionDialog } from './DefinitionDialog';
import { canEditCombination, useCombinationAuthority, type CombinationAuthority } from './permissions';
import { CombinationPreview } from './Preview';
import { CombinationVersions } from './Versions';
import './style.css';

const statusLabels = { draft: '草稿', published: '已发布', archived: '已归档' };
export function CombinationLibrary({ authority }: { authority: CombinationAuthority }) {
    const [keyword, setKeyword] = useState(''), [status, setStatus] = useState('all'), [filters, setFilters] = useState({ keyword: '', status: 'all' }), [page, setPage] = useState(1);
    const [revision, refresh] = useState(0), [form, setForm] = useState<{ value: ComponentCombination | null } | null>(null), [versions, setVersions] = useState<ComponentCombination | null>(null), [preview, setPreview] = useState<ComponentCombination | null>(null);
    const [confirm, setConfirm] = useState<{ value: ComponentCombination; kind: 'publish' | 'delete'; actor: string } | null>(null), [notice, setNotice] = useState(''), action = useAction();
    const list = useResource(JSON.stringify([filters, revision, authority.userId, readToken()]), signal => fetchCombinations({ keyword: filters.keyword, ...(filters.status === 'all' ? {} : { status: filters.status }) }, signal));
    const pages = Math.max(1, Math.ceil((list.data?.length || 0) / 10)), at = Math.min(page, pages);
    const reload = () => refresh(value => value + 1), saved = (value: ComponentCombination) => { setNotice('「' + value.name + '」已保存为草稿。'); reload(); };
    return <main className="combination-library workspace-list-page" aria-label="组件组合">
        <form className="combination-filter workspace-list-toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setFilters({ keyword: keyword.trim(), status }); reload(); }}>
            <Input aria-label="搜索组件组合" placeholder="搜索名称或描述" value={keyword} onChange={event => setKeyword(event.target.value)} /><Select label="筛选组合状态" value={status} onValueChange={setStatus} options={[{ value: 'all', label: '全部状态' }, ...Object.entries(statusLabels).map(([value, label]) => ({ value, label }))]} /><Button type="submit" disabled={list.loading}>查询组合</Button>
            <div className="workspace-list-actions"><Button variant="primary" disabled={!authority.manage || action.busy} onClick={() => setForm({ value: null })}>新建空组合</Button></div>
        </form>
        {!authority.manage && <p className="muted" role="status">当前为查看模式，管理组合需要相应权限。</p>}{notice && <p className="muted" role="status">{notice}</p>}
        <section aria-label="组件组合列表" aria-busy={list.loading}>{list.loading ? <Spinner showLabel label="读取组件组合" /> : list.error ? <EmptyState title="组件组合读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> : !list.data?.length ? <EmptyState title="暂无匹配的组件组合" description="调整筛选，或创建可复用组合。" /> : <div className="combination-table-scroll"><table className="combination-table"><thead><tr><th>名称</th><th>状态</th><th>版本</th><th>组件数</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{list.data.slice((at - 1) * 10, at * 10).map(value => {
            const editable = canEditCombination(authority, value);
            return <tr key={value.id}><td><strong>{value.name}</strong><p className="muted">{value.description || '—'}</p></td><td><Badge>{statusLabels[value.status]}</Badge></td><td>v{value.version}</td><td>{value.definition.components.length}</td><td>{value.updatedAt ? new Date(value.updatedAt).toLocaleString('zh-CN') : '—'}</td><td><div className="combination-actions">
                <Button size="sm" onClick={() => setPreview(value)}>预览</Button><Link to={'/glrich/component-combination/editor/' + encodeURIComponent(value.id)}>{editable ? '画布编辑' : '查看画布'}</Link><Button size="sm" disabled={action.busy || !editable} onClick={() => setForm({ value })}>JSON</Button><Button size="sm" disabled={action.busy || !editable || !value.definition.components.length} onClick={() => setConfirm({ value, kind: 'publish', actor: readToken() })}>发布</Button><Button size="sm" onClick={() => setVersions(value)}>版本</Button><Button size="sm" variant="danger" disabled={action.busy || !editable} onClick={() => setConfirm({ value, kind: 'delete', actor: readToken() })}>删除</Button>
            </div></td></tr>;
        })}</tbody></table></div>}</section>
        {list.data?.length ? <nav className="workspace-list-pagination" aria-label="组合分页"><span>共 {list.data.length} 个组合</span><div><Button size="sm" disabled={at === 1} onClick={() => setPage(at - 1)}>上一页</Button><span>{at} / {pages}</span><Button size="sm" disabled={at === pages} onClick={() => setPage(at + 1)}>下一页</Button></div></nav> : null}
        {form && <CombinationDefinitionDialog value={form.value} allowed={form.value ? canEditCombination(authority, form.value) : authority.manage} close={() => setForm(null)} saved={saved} />}
        {versions && <CombinationVersions value={versions} allowed={canEditCombination(authority, versions)} close={() => setVersions(null)} saved={saved} />}
        {preview && <Dialog open onOpenChange={open => { if (!open) setPreview(null); }}><DialogContent title="组件组合预览" description={preview.name} className="combination-preview-dialog"><CombinationPreview definition={preview.definition} name={preview.name} /></DialogContent></Dialog>}
        {confirm && <Dialog open onOpenChange={open => { if (!open && !action.busy) setConfirm(null); }}><DialogContent title={confirm.kind === 'delete' ? '删除组件组合？' : '发布组件组合？'} description={confirm.kind === 'delete' ? '将删除所选组合，请确认当前操作。' : '将当前草稿保存为独立发布版本。'}><p>{confirm.value.name}</p>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={() => setConfirm(null)}>取消</Button><Button variant={confirm.kind === 'delete' ? 'danger' : 'primary'} disabled={action.busy || !canEditCombination(authority, confirm.value)} onClick={() => {
                void action.run(async () => {
                    const allowed = canEditCombination(authority, confirm.value);
                    assertActor(confirm.actor, allowed);
                    if (confirm.kind === 'delete') await deleteCombination(confirm.value.id);
                    else await publishCombination(confirm.value.id, confirm.value.revisionToken);
                    assertActor(confirm.actor, allowed);
                }, () => { setNotice(confirm.kind === 'delete' ? '组件组合已删除。' : '组件组合已发布。'); setConfirm(null); reload(); });
            }}>确认{confirm.kind === 'delete' ? '删除组合' : '发布组合'}</Button></div>
        </DialogContent></Dialog>}
    </main>;
}
export function CombinationLibraryRoute() {
    const authority = useCombinationAuthority();
    return <CombinationLibrary key={authority.userId + ':' + readToken()} authority={authority} />;
}
