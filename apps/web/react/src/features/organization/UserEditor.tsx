import { useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Switch, Textarea } from '@w3d/ui';
import { useAction } from '../data/useResource';
import { createUser, encryptPassword, updateUser, type PlatformUser, type UserInput } from './api';
import { assertActor, type OrganizationAuthority } from './authority';

export function UserEditor({ user, authority, close, complete }: { user?: PlatformUser; authority: OrganizationAuthority; close: () => void; complete: () => void }) {
    const { actor, users, admin } = authority;
    const builtInAdmin = user?.username.toLowerCase() === 'admin';
    const [form, setForm] = useState<UserInput>({
        username: user?.username || '', nickname: user?.nickname || '', email: user?.email || '',
        status: user?.status ?? 1, remark: user?.remark || '',
        isSuperAdmin: admin && !builtInAdmin ? Number(Boolean(user?.isSuperAdmin)) : undefined
    });
    const [password, setPassword] = useState(''), [initial] = useState(() => JSON.stringify(form));
    const [discard, setDiscard] = useState(false), action = useAction();
    const requestClose = () => { if (!action.busy) { if (JSON.stringify(form) !== initial || password) setDiscard(true); else close(); } };
    const save = () => {
        void action.run(async () => {
            assertActor(actor, users);
            const payload = { ...form, username: form.username.trim(), nickname: form.nickname.trim(), email: form.email.trim() };
            if (user) await updateUser(user.id, payload);
            else {
                const { encrypted, keyId } = await encryptPassword(password);
                assertActor(actor, users);
                await createUser({ ...payload, password: encrypted, keyId });
            }
            assertActor(actor, users);
        }, () => { setPassword(''); complete(); close(); });
    };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title={user ? '编辑用户' : '新增用户'} description="设置用户基本资料、账户状态与管理员身份。"><form onSubmit={event => { event.preventDefault(); save(); }}><fieldset disabled={action.busy || !users}>
        <div className="organization-form-grid"><FormField label="账号">{props => <Input {...props} required minLength={2} maxLength={50} value={form.username} disabled={Boolean(user)} autoComplete="off" onChange={event => setForm(before => ({ ...before, username: event.target.value }))} />}</FormField><FormField label="昵称">{props => <Input {...props} value={form.nickname} maxLength={100} onChange={event => setForm(before => ({ ...before, nickname: event.target.value }))} />}</FormField></div>
        {!user && <FormField label="初始密码">{props => <Input {...props} required type="password" minLength={6} maxLength={100} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} />}</FormField>}
        <FormField label="邮箱">{props => <Input {...props} type="email" value={form.email} onChange={event => setForm(before => ({ ...before, email: event.target.value }))} />}</FormField>
        <FormField label="启用用户">{props => <Switch {...props} aria-label="启用用户" checked={form.status === 1} onCheckedChange={checked => setForm(before => ({ ...before, status: checked ? 1 : 0 }))} />}</FormField>
        <FormField label="超级管理员">{props => <Switch {...props} aria-label="超级管理员" disabled={!admin || builtInAdmin} checked={builtInAdmin || form.isSuperAdmin === 1} onCheckedChange={checked => setForm(before => ({ ...before, isSuperAdmin: checked ? 1 : 0 }))} />}</FormField>
        <FormField label="备注">{props => <Textarea {...props} rows={3} value={form.remark} onChange={event => setForm(before => ({ ...before, remark: event.target.value }))} />}</FormField>
        </fieldset>{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={requestClose}>取消</Button><Button type="submit" variant="primary" disabled={action.busy || !authority.users}>保存用户</Button></div></form></DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃用户修改？" description="未保存的用户资料将被放弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃修改</Button></div></DialogContent></Dialog>}</>;
}
