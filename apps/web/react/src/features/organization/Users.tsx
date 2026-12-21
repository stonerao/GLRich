import { useEffect, useState } from 'react';
import { Badge, Button, Checkbox, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { useAction, useResource } from '../data/useResource';
import { deleteUser, fetchUser, fetchUsers, setUserStatus, type PlatformUser } from './api';
import { assertActor, type OrganizationAuthority } from './authority';
import { ConfirmAction, Pager, statusOptions } from './common';
import { PasswordReset, UserRoles } from './UserActions';
import { UserEditor } from './UserEditor';

const emptyFilter = { username: '', nickname: '', status: 'all' };

interface UserConfirmation {
    title: string;
    description: string;
    ids: string[];
    execute: () => Promise<unknown>;
}

export function Users({ authority, refreshPermissions, refreshAccount }: {
    authority: OrganizationAuthority;
    refreshPermissions: () => void;
    refreshAccount: () => void;
}) {
    const [filter, setFilter] = useState(emptyFilter);
    const [query, setQuery] = useState({ page: 1, size: 10, ...emptyFilter });
    const [selected, select] = useState<string[]>([]);
    const [editor, setEditor] = useState<PlatformUser | 'create' | null>(null);
    const [roles, setRoles] = useState<PlatformUser | null>(null);
    const [password, setPassword] = useState<PlatformUser | null>(null);
    const [confirm, setConfirm] = useState<UserConfirmation | null>(null);
    const action = useAction();
    const { actor, users } = authority;
    const list = useResource(JSON.stringify(query), async signal => {
        assertActor(actor, users);
        const result = await fetchUsers({
            page: query.page,
            size: query.size,
            username: query.username,
            nickname: query.nickname,
            ...(query.status === 'all' ? {} : { status: Number(query.status) })
        }, signal);
        assertActor(actor, users);
        return result;
    }, users);
    const lastPage = list.data ? Math.max(1, list.data.pages) : query.page;
    useEffect(() => {
        if (query.page > lastPage) {
            setQuery(before => ({ ...before, page: lastPage }));
            select([]);
        }
    }, [query.page, lastPage]);

    const canEdit = (user: PlatformUser) => users && (authority.admin || !user.isSuperAdmin);
    const selectable = (list.data?.records || []).filter(canEdit).map(user => user.id);
    const selectedIds = selectable.filter(id => selected.includes(id));
    const allSelected = selectable.length > 0 && selectable.length === selectedIds.length;
    const reload = () => { select([]); list.reload(); };
    const applyFilter = (next: typeof emptyFilter) => {
        select([]);
        setQuery(before => ({ ...before, ...next, page: 1 }));
    };
    const complete = (ids: string[]) => {
        reload();
        if (ids.includes(authority.userId)) refreshAccount();
    };
    const batch = (enabled: boolean) => {
        const ids = selectedIds;
        setConfirm({
            title: enabled ? '批量启用用户' : '批量停用用户',
            description: enabled ? '将启用已选中的 ' + ids.length + ' 个用户。' :
                '将停用已选中的 ' + ids.length + ' 个用户，同时停止其当前会话的访问。',
            ids,
            execute: () => setUserStatus(ids, enabled)
        });
    };
    const editUser = (user: PlatformUser) => {
        void action.run(async () => {
            assertActor(actor, canEdit(user));
            const detail = await fetchUser(user.id);
            assertActor(actor, canEdit(detail));
            return detail;
        }, setEditor);
    };

    return <section aria-label="用户管理">
        <div className="workspace-list-toolbar"><form className="organization-filter workspace-list-filters" onSubmit={event => {
            event.preventDefault();
            applyFilter(filter);
        }}>
            <Input aria-label="搜索用户账号" placeholder="账号" value={filter.username}
                onChange={event => setFilter(before => ({ ...before, username: event.target.value }))} />
            <Input aria-label="搜索用户昵称" placeholder="昵称" value={filter.nickname}
                onChange={event => setFilter(before => ({ ...before, nickname: event.target.value }))} />
            <Select label="用户状态" options={statusOptions} value={filter.status}
                onValueChange={status => setFilter(before => ({ ...before, status }))} />
            <Button type="submit">查询用户</Button>
            <Button onClick={() => { setFilter(emptyFilter); applyFilter(emptyFilter); }}>重置</Button>
        </form>
        <div className="workspace-list-actions">
            <Button variant="primary" disabled={!users} onClick={() => setEditor('create')}>新增用户</Button>
            <Button disabled={!selectedIds.length} onClick={() => batch(true)}>批量启用</Button>
            <Button disabled={!selectedIds.length} onClick={() => batch(false)}>批量停用</Button>
            <span className="muted">已选 {selectedIds.length} 项</span>
            <Button variant="ghost" disabled={list.loading} onClick={reload}>刷新用户</Button>
        </div></div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {list.loading ? <Spinner label="读取用户" /> : list.error ?
            <EmptyState title="用户读取失败" description={list.error} action={<Button onClick={list.reload}>重试</Button>} /> :
            !list.data?.records.length ? <EmptyState title="暂无匹配用户" /> :
            <div className="organization-table-wrap">
                <table className="project-table organization-users">
                    <thead><tr>
                        <th><Checkbox aria-label="选择当前页可管理的用户" disabled={!selectable.length}
                            checked={allSelected ? true : selectedIds.length > 0 ? 'indeterminate' : false}
                            onCheckedChange={checked => select(checked === true ? selectable : [])} /></th>
                        <th>账号 / 昵称</th><th>邮箱</th><th>角色</th><th>管理员</th><th>状态</th><th>创建时间</th><th>操作</th>
                    </tr></thead>
                    <tbody>{list.data.records.map(user => {
                        const editable = canEdit(user);
                        return <tr key={user.id}>
                            <td><Checkbox aria-label={'选择用户 ' + user.username} checked={selectedIds.includes(user.id)}
                                disabled={!editable}
                                onCheckedChange={checked => select(before => checked === true ? [...before, user.id] : before.filter(id => id !== user.id))} /></td>
                            <td><strong>{user.username}</strong><small>{user.nickname || '—'}</small></td>
                            <td>{user.email || '—'}</td><td>{user.roleNames?.join('、') || '—'}</td>
                            <td>{user.isSuperAdmin ? <Badge>超级管理员</Badge> : '—'}</td>
                            <td><Badge tone={user.status === 1 ? 'success' : 'neutral'}>{user.status === 1 ? '已启用' : '已停用'}</Badge></td>
                            <td>{user.createTime ? new Date(user.createTime).toLocaleString('zh-CN') : '—'}</td>
                            <td><div className="organization-row-actions">
                                <Button size="sm" disabled={action.busy || !editable} onClick={() => editUser(user)}>编辑用户 {user.username}</Button>
                                <Button size="sm" disabled={!authority.roles} onClick={() => setRoles(user)}>分配角色 {user.username}</Button>
                                <Button size="sm" disabled={!editable} onClick={() => setPassword(user)}>重置密码 {user.username}</Button>
                                <Button size="sm" variant="ghost" disabled={!editable} onClick={() => setConfirm({
                                    title: '删除用户', description: '确认删除用户「' + user.username + '」？删除后无法继续登录。',
                                    ids: [user.id], execute: () => deleteUser(user.id)
                                })}>删除用户 {user.username}</Button>
                            </div></td>
                        </tr>;
                    })}</tbody>
                </table>
            </div>}
        <Pager page={query.page} size={query.size} total={list.data?.total || 0} busy={list.loading}
            change={(page, size) => { select([]); setQuery(before => ({ ...before, page, size })); }} />
        {editor && <UserEditor user={editor === 'create' ? undefined : editor} authority={authority}
            close={() => setEditor(null)} complete={() => complete(editor === 'create' ? [] : [editor.id])} />}
        {roles && <UserRoles user={roles} authority={authority} close={() => setRoles(null)}
            complete={() => { reload(); if (roles.id === authority.userId) refreshPermissions(); }} />}
        {password && <PasswordReset user={password} authority={authority} close={() => setPassword(null)} />}
        {confirm && <ConfirmAction title={confirm.title} description={confirm.description} execute={confirm.execute}
            actor={actor} allowed={users} close={() => setConfirm(null)} complete={() => complete(confirm.ids)} />}
    </section>;
}
