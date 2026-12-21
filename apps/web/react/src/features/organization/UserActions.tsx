import { useEffect, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FormField, Input, Spinner } from '@w3d/ui';
import { useAction, useResource } from '../data/useResource';
import { assignUserRoles, encryptPassword, fetchRoleOptions, fetchUserRoles, resetPassword, type PlatformUser } from './api';
import { assertActor, type OrganizationAuthority } from './authority';

export function UserRoles({ user, authority, close, complete }: { user: PlatformUser; authority: OrganizationAuthority; close: () => void; complete: () => void }) {
    const [busy, setBusy] = useState(false);
    const resource = useResource(user.id, async signal => {
        assertActor(authority.actor, authority.roles);
        const [roles, selected] = await Promise.all([fetchRoleOptions(signal), fetchUserRoles(user.id, signal)]);
        assertActor(authority.actor, authority.roles);
        return { roles, selected };
    }, authority.roles);
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}><DialogContent title={'分配角色 · ' + user.username} description="为此用户分配角色。">{resource.loading ? <Spinner label="读取用户角色" /> : resource.error ? <EmptyState title="角色读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : resource.data && <RoleAssignment user={user} roles={resource.data.roles} selected={resource.data.selected.map(x => x.id)} actor={authority.actor} allowed={authority.roles} close={close} complete={complete} onBusy={setBusy} />}</DialogContent></Dialog>;
}
function RoleAssignment({ user, roles, selected, actor, allowed, close, complete, onBusy }: { user: PlatformUser; roles: Awaited<ReturnType<typeof fetchRoleOptions>>; selected: string[]; actor: string; allowed: boolean; close: () => void; complete: () => void; onBusy: (busy: boolean) => void }) {
    const [ids, setIds] = useState(selected), action = useAction(), hidden = ids.filter(id => !roles.some(role => role.id === id));
    useEffect(() => { onBusy(action.busy); }, [action.busy, onBusy]);
    const save = () => {
        void action.run(async () => {
            assertActor(actor, allowed);
            await assignUserRoles(user.id, ids);
            assertActor(actor, allowed);
        }, () => { complete(); close(); });
    };
    return <><fieldset disabled={action.busy || !allowed} className="organization-role-options">{roles.map(role => <label key={role.id}><Checkbox aria-label={'分配角色 ' + role.roleName} checked={ids.includes(role.id)} onCheckedChange={checked => setIds(before => checked === true ? [...before, role.id] : before.filter(id => id !== role.id))} /><span>{role.roleName}<small>{role.roleCode}</small></span></label>)}{!roles.length && <p className="muted">暂无已启用的角色</p>}{hidden.length > 0 && <p className="muted">另有 {hidden.length} 个已分配但未启用的角色，保存时保留。</p>}</fieldset>{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button variant="primary" disabled={action.busy || !allowed} onClick={save}>保存用户角色</Button></div></>;
}
export function PasswordReset({ user, authority, close }: { user: PlatformUser; authority: OrganizationAuthority; close: () => void }) {
    const [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), action = useAction();
    const { actor, users } = authority;
    const save = () => {
        if (password !== confirm) {
            action.setError('两次密码不一致');
            return;
        }
        void action.run(async () => {
            assertActor(actor, users);
            const value = await encryptPassword(password);
            assertActor(actor, users);
            await resetPassword(user.id, value.encrypted, value.keyId);
            assertActor(actor, users);
        }, () => { setPassword(''); setConfirm(''); close(); });
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={'重置密码 · ' + user.username} description="设置新的登录密码。"><form onSubmit={event => { event.preventDefault(); save(); }}><FormField label="新密码">{props => <Input {...props} required minLength={6} maxLength={100} type="password" autoComplete="new-password" disabled={action.busy} value={password} onChange={event => setPassword(event.target.value)} />}</FormField><FormField label="确认密码">{props => <Input {...props} required type="password" autoComplete="new-password" disabled={action.busy} value={confirm} onChange={event => setConfirm(event.target.value)} />}</FormField>{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button type="submit" variant="primary" disabled={action.busy || !users}>确认重置密码</Button></div></form></DialogContent></Dialog>;
}
