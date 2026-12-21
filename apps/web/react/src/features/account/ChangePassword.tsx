import { useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAuth } from '../../app/auth';
import { assertActor } from '../organization/authority';
import { useAction } from '../data/useResource';
import { changeOwnPassword } from './api';

function PasswordInput({ label, name, value, disabled, busy, minLength, change, autoComplete }: { label: string; name: string; value: string; disabled: boolean; busy: boolean; minLength?: number; change: (value: string) => void; autoComplete: string }) {
    const [visible, setVisible] = useState(false);
    return <FormField label={label}>{props => <div className="account-password-field"><Input {...props} name={name} type={visible ? 'text' : 'password'} required minLength={minLength} autoComplete={autoComplete} disabled={disabled} readOnly={busy} value={value} onChange={event => change(event.target.value)} /><Button size="sm" disabled={disabled || busy} aria-label={(visible ? '隐藏' : '显示') + label} aria-pressed={visible} onClick={() => setVisible(before => !before)}>{visible ? '隐藏' : '显示'}</Button></div>}</FormField>;
}
export function ChangePassword({ allowed, close, complete }: { allowed: boolean; close: () => void; complete: () => void }) {
    const { user } = useAuth();
    const [actor] = useState(readToken), [oldPassword, setOldPassword] = useState(''), [newPassword, setNewPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [discard, setDiscard] = useState(false), action = useAction(), disabled = action.busy || !allowed;
    const requestClose = () => { if (!action.busy) { if (oldPassword || newPassword || confirmation) setDiscard(true); else close(); } };
    const fields = { disabled: !allowed, busy: action.busy };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent className="account-password-dialog" title="修改密码" description="验证当前密码后设置新密码。"><form onSubmit={event => {
        event.preventDefault();
        if (disabled) return;
        if (newPassword !== confirmation) { action.setError('两次输入的密码不一致'); return; }
        void action.run(async () => { assertActor(actor, allowed); return changeOwnPassword(oldPassword, newPassword, actor); }, () => { complete(); close(); });
    }}>
        <input hidden name="username" autoComplete="username" value={user?.username || ''} readOnly />
        <fieldset disabled={!allowed}>
            <PasswordInput {...fields} name="currentPassword" label="旧密码" value={oldPassword} autoComplete="current-password" change={setOldPassword} />
            <PasswordInput {...fields} name="newPassword" label="新密码" value={newPassword} minLength={6} autoComplete="new-password" change={setNewPassword} />
            <PasswordInput {...fields} name="confirmPassword" label="确认密码" value={confirmation} minLength={6} autoComplete="new-password" change={setConfirmation} />
        </fieldset>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}<footer className="dialog-actions"><Button disabled={action.busy} onClick={requestClose}>取消</Button><Button type="submit" variant="primary" disabled={disabled}>{action.busy ? '正在修改…' : '确认修改'}</Button></footer></form></DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃密码输入？" description="关闭后清空尚未提交的密码。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃输入</Button></div></DialogContent></Dialog>}</>;
}
