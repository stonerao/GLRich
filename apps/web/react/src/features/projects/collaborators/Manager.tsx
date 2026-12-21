import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Badge, Button, Checkbox, Dialog, DialogContent, EmptyState, FormField, SearchSelect, Select, Spinner, Textarea } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { addProjectCollaborators, fetchCollaboratorOptions, fetchProjectCollaborators, removeProjectCollaborator, setProjectCollaboratorPermission, setProjectCollaboratorStatus, type CollaboratorPermission, type CollaboratorTarget, type ProjectCollaborator } from '../../../api/collaborators';
import type { Project } from '../../../api/projects';
import { useAuth } from '../../../app/auth';
import { useAction, useResource } from '../../data/useResource';
import './styles.css';

class BatchRemovalError extends Error {
    constructor(completed: number, readonly original: unknown) {
        super(`已移除 ${completed} 项，其他项未全部处理：${original instanceof Error ? original.message : '操作失败'}`);
    }
}

export function ProjectCollaborators({ project, close, changed }: { project: Project; close: () => void; changed: () => void }) {
    const auth = useAuth(), [actor] = useState(() => ({ id: auth.user?.id || '', token: readToken() }));
    const currentUser = useRef(auth.user?.id), alive = useRef(false); currentUser.current = auth.user?.id;
    const sameActor = () => Boolean(actor.id && actor.token && currentUser.current === actor.id && readToken() === actor.token);
    const identityValid = sameActor();
    const resource = useResource(project.id + ':' + actor.id, async signal => {
        const [collaborators, options] = await Promise.all([fetchProjectCollaborators(project.id, signal), fetchCollaboratorOptions(project.id, signal)]);
        if (!sameActor()) throw Error('登录身份已变化，请重新打开协作者管理');
        return { collaborators, ...options };
    }, identityValid);
    const action = useAction(), [refreshing, setRefreshing] = useState(false), [uncertain, setUncertain] = useState(false), [notice, setNotice] = useState('');
    const previous = useRef<typeof resource.data>(null);
    const [selected, setSelected] = useState<string[]>([]), [targets, setTargets] = useState<string[]>([]), [targetType, setTargetType] = useState<CollaboratorTarget>('USER'), [permission, setPermission] = useState<CollaboratorPermission>('VIEW'), [remark, setRemark] = useState('');
    const [removing, setRemoving] = useState<string[] | null>(null), [granting, setGranting] = useState<ProjectCollaborator | null>(null), data = identityValid ? resource.data : null;
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => {
        if (!refreshing || resource.loading) return;
        if (resource.data && resource.data !== previous.current) setRefreshing(false);
        else if (resource.error) setRefreshing(false);
    }, [refreshing, resource.loading, resource.data, resource.error]);
    useEffect(() => { if (data) setSelected(current => current.filter(id => data.collaborators.some(item => item.id === id))); }, [data]);
    const reload = () => { previous.current = resource.data; setRefreshing(true); resource.reload(); };
    const assertActor = () => { if (!alive.current || !sameActor()) throw Error('登录身份已变化，请重新打开协作者管理并核对操作结果'); };
    const perform = (operation: (assertCurrent: () => void) => Promise<unknown>, complete?: () => void) => {
        if (!data || !identityValid || action.busy || refreshing || uncertain) return;
        setNotice('');
        void action.run(async () => {
            assertActor();
            try { await operation(assertActor); assertActor(); }
            catch (reason) {
                const cause = reason instanceof BatchRemovalError ? reason.original : reason;
                if (alive.current && cause instanceof ApiError && (cause.status === 0 || cause.status >= 500)) setUncertain(true);
                throw reason;
            } finally {
                if (alive.current && sameActor()) { reload(); changed(); }
            }
        }, () => { complete?.(); setNotice('协作者列表已更新'); });
    };
    const collaborators = data?.collaborators || [], users = data?.users || [], roles = data?.roles || [];
    const existing = new Set(collaborators.filter(item => item.targetType === targetType).map(item => item.targetId));
    const available = (targetType === 'USER' ? users : roles).filter(item => (targetType !== 'USER' || item.id !== actor.id) && !existing.has(item.id));
    const options = available.filter(item => !targets.includes(item.id)).map(item => ({ value: item.id, label: item.name + (item.extra && item.extra !== item.name ? ' · ' + item.extra : '') }));
    const targetName = (type: CollaboratorTarget, id: string, fallback: string) => { const item = (type === 'USER' ? users : roles).find(entry => entry.id === id); return item ? item.name + (item.extra && item.extra !== item.name ? ' · ' + item.extra : '') : fallback; };
    const blocked = action.busy || refreshing || uncertain || !data || !identityValid;
    const canAdd = targets.length > 0 && targets.every(id => available.some(user => user.id === id));
    const allSelected = collaborators.length > 0 && selected.length === collaborators.length;
    const remainingRemoval = removing ? collaborators.filter(item => removing.includes(item.id)) : [];
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!canAdd) return;
        perform(() => addProjectCollaborators(project.id, targetType, targets, permission, remark), () => { setTargets([]); setRemark(''); });
    };
    const remove = () => {
        if (!remainingRemoval.length) { setRemoving(null); return; }
        const ids = remainingRemoval.map(item => item.id);
        perform(async assertCurrent => {
            let completed = 0;
            try { for (const id of ids) { assertCurrent(); await removeProjectCollaborator(project.id, id); completed++; } }
            catch (reason) { if (completed) throw new BatchRemovalError(completed, reason); throw reason; }
        }, () => { setRemoving(null); setSelected([]); });
    };
    return <><Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent className="project-collaborators-dialog" title="协作者管理" description={project.projectName + ' · 项目所有者可以管理用户和角色的查看或编辑权限。'}>
        <p className="muted">角色权限适用于该角色的当前及后续成员；同一用户的个人授权优先。历史角色须逐条确认，部门和地区记录仍不参与权限计算。</p>
        {!identityValid ? <EmptyState title="登录身份已变化" description="请关闭窗口并重新打开，以当前账号重新读取。" /> : resource.loading && !data ? <Spinner label="读取协作者" /> : resource.error && !data ? <EmptyState title="协作者读取失败" description={resource.error} action={<Button disabled={action.busy} onClick={reload}>重试</Button>} /> : data && <>
            <section aria-label="协作者列表"><div className="project-collaborators-heading"><h3>协作者 <span className="muted">{collaborators.length}</span></h3><div className="project-filters"><Button size="sm" disabled={action.busy || refreshing} onClick={reload}>刷新</Button><Button size="sm" variant="danger" disabled={blocked || !selected.length} onClick={() => { action.setError(''); setRemoving(selected); }}>批量移除{selected.length ? ` (${selected.length})` : ''}</Button></div></div>
                {!collaborators.length ? <p className="muted">尚未添加协作者。</p> : <div className="project-table-wrap project-collaborators-table"><table className="project-table"><thead><tr><th><Checkbox aria-label="选择全部协作者" checked={allSelected ? true : selected.length ? 'indeterminate' : false} disabled={blocked} onCheckedChange={value => setSelected(value === true ? collaborators.map(item => item.id) : [])} /></th><th>名称</th><th>权限</th><th>状态</th><th>操作</th></tr></thead>
                    <tbody>{collaborators.map(item => { const user = item.targetType === 'USER', role = item.targetType === 'ROLE', confirmed = item.roleGrantConfirmed === true, roleAvailable = roles.some(entry => entry.id === item.targetId), name = user || role ? targetName(user ? 'USER' : 'ROLE', item.targetId, item.targetName || item.targetId) : item.targetName || item.targetId, enabled = Number(item.status ?? 1) === 1, access = item.permissionType === 'EDIT' ? 'EDIT' : 'VIEW', effective = enabled && (user || role && confirmed && roleAvailable), statusText = user ? enabled ? '已启用' : '已停用' : role ? !confirmed ? '待确认' : !enabled ? '已停用' : roleAvailable ? '已启用' : '角色不可用' : '未生效'; return <tr key={item.id}>
                        <td><Checkbox aria-label={'选择协作者 ' + name} checked={selected.includes(item.id)} disabled={blocked} onCheckedChange={value => setSelected(current => value === true ? [...current, item.id] : current.filter(id => id !== item.id))} /></td>
                        <td><strong>{name}</strong>{item.remark && <small>{item.remark}</small>}{role && <small>角色</small>}{!user && !role && <small>{item.targetType} · 不参与权限计算</small>}</td>
                        <td>{user || role && confirmed ? <Select label={name + '的权限'} value={access} disabled={blocked} options={[{ value: 'VIEW', label: '只读' }, { value: 'EDIT', label: '可编辑' }]} onValueChange={value => perform(() => setProjectCollaboratorPermission(project.id, item.id, value as CollaboratorPermission))} /> : <span>{access === 'EDIT' ? '可编辑' : '只读'}（未生效）</span>}</td>
                        <td><Badge tone={effective ? 'success' : 'neutral'}>{statusText}</Badge></td>
                        <td><div className="project-filters">{user && <Button size="sm" variant="ghost" disabled={blocked} onClick={() => perform(() => setProjectCollaboratorStatus(project.id, item.id, enabled ? 0 : 1))}>{enabled ? '停用' : '启用'}</Button>}{role && (confirmed && enabled ? <Button size="sm" variant="ghost" disabled={blocked} onClick={() => perform(() => setProjectCollaboratorStatus(project.id, item.id, 0))}>停用</Button> : <Button size="sm" variant="ghost" disabled={blocked || !roleAvailable} onClick={() => { action.setError(''); setGranting(item); }}>启用</Button>)}<Button size="sm" variant="ghost" disabled={blocked} onClick={() => { action.setError(''); setRemoving([item.id]); }}>移除</Button></div></td>
                    </tr>; })}</tbody></table></div>}
            </section>
            <form className="project-collaborators-form" onSubmit={submit}><h3>添加协作者</h3>
                <FormField label="协作者类型">{props => <Select {...props} label="协作者类型" value={targetType} disabled={blocked} options={[{ value: 'USER', label: '用户' }, { value: 'ROLE', label: '角色' }]} onValueChange={value => { setTargetType(value as CollaboratorTarget); setTargets([]); }} />}</FormField>
                <FormField label={targetType === 'USER' ? '选择用户' : '选择角色'}>{props => <SearchSelect {...props} label={targetType === 'USER' ? '选择协作者用户' : '选择协作者角色'} value="" options={options} disabled={blocked || !options.length} placeholder={targetType === 'USER' ? '搜索并添加用户' : '搜索并添加角色'} onValueChange={id => setTargets(current => [...current, id])} />}</FormField>
                {targets.length > 0 && <ul className="project-collaborators-targets" aria-label="待添加协作者">{targets.map(id => <li key={id}><span>{targetName(targetType, id, id)}</span><Button size="sm" variant="ghost" aria-label={'移除待添加协作者 ' + targetName(targetType, id, id)} disabled={blocked} onClick={() => setTargets(current => current.filter(item => item !== id))}>移除</Button></li>)}</ul>}
                <div className="project-collaborators-fields"><FormField label="权限">{props => <Select {...props} label="新协作者权限" value={permission} disabled={blocked} options={[{ value: 'VIEW', label: '只读' }, { value: 'EDIT', label: '可编辑' }]} onValueChange={value => setPermission(value as CollaboratorPermission)} />}</FormField><FormField label="备注">{props => <Textarea {...props} rows={2} maxLength={500} value={remark} disabled={blocked} onChange={event => setRemark(event.target.value)} />}</FormField></div>
                {targetType === 'ROLE' && <p className="muted">添加后，该角色的当前及后续成员将获得所选权限。</p>}
                {targets.length > 0 && !canAdd && <p className="form-error" role="status">所选协作者已不在可添加列表，请调整选择。</p>}
                <div className="dialog-actions"><Button type="submit" variant="primary" disabled={blocked || !canAdd}>{action.busy && <Spinner />}添加协作者</Button></div>
            </form>
        </>}
        {refreshing && <p role="status">正在核对协作者列表…</p>}{uncertain && <div role="status" className="form-error">操作结果尚未确认，请刷新列表核对后再继续。 <Button size="sm" disabled={refreshing || !data || !identityValid} onClick={() => setUncertain(false)}>已核对，继续</Button></div>}{notice && !refreshing && <p role="status">{notice}</p>}{!removing && !granting && action.error && <p role="alert" className="form-error">{action.error}</p>}
        <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>完成</Button></div>
    </DialogContent></Dialog>
        {granting && <Dialog open onOpenChange={open => { if (!open && !action.busy) setGranting(null); }}><DialogContent title="确认启用角色权限" description="启用后，角色的当前及后续成员将获得该项目权限。">
            <p>确认启用 {targetName('ROLE', granting.targetId, granting.targetName || granting.targetId)} 的{granting.permissionType === 'EDIT' ? '编辑' : '只读'}权限？</p>{action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={() => setGranting(null)}>取消</Button><Button variant="primary" disabled={blocked || !roles.some(role => role.id === granting.targetId)} onClick={() => perform(() => setProjectCollaboratorStatus(project.id, granting.id, 1, true), () => setGranting(null))}>确认启用</Button></div>
        </DialogContent></Dialog>}
        {removing && <Dialog open onOpenChange={open => { if (!open && !action.busy) setRemoving(null); }}><DialogContent title="移除协作者" description="移除后，用户将失去通过此协作者记录获得的项目权限。">
            <p>确认移除 {remainingRemoval.length} 项协作者记录？</p>{action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={() => setRemoving(null)}>取消</Button><Button variant="danger" disabled={blocked || !remainingRemoval.length} onClick={remove}>确认移除</Button></div>
        </DialogContent></Dialog>}
    </>;
}
