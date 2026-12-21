import { useEffect, useState } from 'react';
import { Badge, Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { useAction, useResource } from '../data/useResource';
import { deleteRole, fetchRole, fetchRoles, type Role } from './api';
import { assertActor, type OrganizationAuthority } from './authority';
import { ConfirmAction, Pager, statusOptions } from './common';
import { RoleEditor } from './RoleEditor';

const emptyFilter = { name: '', status: 'all' };

export function Roles({ authority, refreshPermissions }: {
    authority: OrganizationAuthority;
    refreshPermissions: () => void;
}) {
    const [filter, setFilter] = useState(emptyFilter);
    const [query, setQuery] = useState({ page: 1, size: 10, roleName: '', status: 'all' });
    const [editor, setEditor] = useState<Role | 'create' | null>(null);
    const [removing, setRemoving] = useState<Role | null>(null);
    const action = useAction();
    const { roles, actor } = authority;
    const list = useResource(JSON.stringify(query), async signal => {
        assertActor(actor, roles);
        const result = await fetchRoles({
            page: query.page,
            size: query.size,
            roleName: query.roleName,
            ...(query.status === 'all' ? {} : { status: Number(query.status) })
        }, signal);
        assertActor(actor, roles);
        return result;
    }, roles);
    const lastPage = list.data ? Math.max(1, list.data.pages) : query.page;
    useEffect(() => {
        if (query.page > lastPage) setQuery(before => ({ ...before, page: lastPage }));
    }, [query.page, lastPage]);

    const applyFilter = (next: typeof emptyFilter) => setQuery(before => ({
        ...before, page: 1, roleName: next.name, status: next.status
    }));
    const complete = () => { list.reload(); refreshPermissions(); };
    const editRole = (id: string) => {
        void action.run(async () => {
            assertActor(actor, roles);
            const detail = await fetchRole(id);
            assertActor(actor, roles);
            return detail;
        }, setEditor);
    };
    return <section aria-label="角色管理">
        <form className="organization-filter workspace-list-toolbar" onSubmit={event => {
            event.preventDefault();
            applyFilter(filter);
        }}>
            <Input aria-label="搜索角色名称" placeholder="角色名称" value={filter.name}
                onChange={event => setFilter(before => ({ ...before, name: event.target.value }))} />
            <Select label="角色状态" options={statusOptions} value={filter.status}
                onValueChange={status => setFilter(before => ({ ...before, status }))} />
            <Button type="submit">查询角色</Button>
            <Button onClick={() => { setFilter(emptyFilter); applyFilter(emptyFilter); }}>重置</Button>
            <div className="workspace-list-actions"><Button variant="primary" disabled={!roles} onClick={() => setEditor('create')}>新增角色</Button></div>
        </form>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {list.loading ? <Spinner label="读取角色" /> : list.error ?
            <EmptyState title="角色读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> :
            !list.data?.records.length ? <EmptyState title="暂无匹配的角色" /> :
            <div className="organization-table-wrap">
                <table className="project-table">
                    <thead><tr><th>角色名称</th><th>编码</th><th>描述</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead>
                    <tbody>{list.data.records.map(role => <tr key={role.id}>
                        <td>{role.roleName}{role.isSystem === 1 && <Badge>系统角色</Badge>}</td>
                        <td>{role.roleCode}</td><td>{role.description || '—'}</td>
                        <td><Badge tone={role.status === 1 ? 'success' : 'neutral'}>{role.status === 1 ? '已启用' : '已停用'}</Badge></td>
                        <td>{role.createTime ? new Date(role.createTime).toLocaleString('zh-CN') : '—'}</td>
                        <td><div className="organization-row-actions">
                            <Button size="sm" disabled={action.busy || !roles} onClick={() => editRole(role.id)}>编辑角色 {role.roleName}</Button>
                            <Button size="sm" variant="ghost" disabled={!roles || role.isSystem === 1}
                                onClick={() => setRemoving(role)}>删除角色 {role.roleName}</Button>
                        </div></td>
                    </tr>)}</tbody>
                </table>
            </div>}
        <Pager page={query.page} size={query.size} total={list.data?.total || 0} busy={list.loading}
            change={(page, size) => setQuery(before => ({ ...before, page, size }))} />
        {editor && <RoleEditor role={editor === 'create' ? undefined : editor} actor={actor} allowed={roles}
            close={() => setEditor(null)} complete={complete} />}
        {removing && <ConfirmAction title="删除角色" description={'删除「' + removing.roleName + '」后，已分配用户将失去该角色权限。'}
            actor={actor} allowed={roles && removing.isSystem !== 1} execute={() => deleteRole(removing.id)}
            close={() => setRemoving(null)} complete={complete} />}
    </section>;
}
