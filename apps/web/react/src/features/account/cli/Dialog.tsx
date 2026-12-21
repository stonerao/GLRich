import { useState } from 'react';
import { Button, Dialog, DialogContent, FormField, Input } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { useAction, useResource } from '../../data/useResource';
import { assertActor } from '../../organization/authority';
import { CliProjectConnection, type CliProjectTarget } from './Connection';
import { CliDistributionSection, useCliDistribution } from './Distribution';
import { fetchCliRollout, issueCliKey, listCliKeys, revokeCliKey, rotateCliKey, type CliKey, type IssuedCliKey } from './api';
import './style.css';

type Confirmation = { key: CliKey; action: 'rotate' | 'revoke' };
const dateLabel = (value: string) => new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export function CliAccessDialog({ close, current }: { close: () => void; current?: CliProjectTarget }) {
    const [actor] = useState(readToken);
    const [name, setName] = useState('');
    const [expiresInDays, setExpiresInDays] = useState(30);
    const [issued, setIssued] = useState<IssuedCliKey | null>(null);
    const [confirm, setConfirm] = useState<Confirmation | null>(null);
    const [copyMessage, setCopyMessage] = useState('');
    const release = useCliDistribution();
    const keys = useResource(actor, listCliKeys, Boolean(actor));
    const { data: rollout } = useResource(actor, fetchCliRollout, Boolean(actor));
    const canIssue = rollout?.canIssue !== false;
    const action = useAction();
    const copy = useAction();

    const showKey = (value: IssuedCliKey) => {
        if (readToken() !== actor) return;
        setIssued(value);
        setCopyMessage('');
        keys.reload();
    };

    const completeConfirmation = () => {
        if (!confirm) return;
        void action.run(async () => {
            assertActor(actor, true);
            return confirm.action === 'rotate' ? rotateCliKey(confirm.key.keyId) : revokeCliKey(confirm.key.keyId);
        }, value => {
            setConfirm(null);
            if ('key' in value) showKey(value);
            else {
                if (issued?.keyId === confirm.key.keyId) setIssued(null);
                keys.reload();
            }
        });
    };

    return <>
        <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
            <DialogContent className="account-cli-dialog" title="Agent 接入" description="通过 GLRich CLI 将 Agent 连接到工程。工程操作沿用当前账号的权限。">
                <CliProjectConnection current={current} actor={actor} release={release.data} />
                <CliDistributionSection release={release} />
                <h3>CLI 凭据</h3>
                {rollout?.canIssue === false && <p role="status">{rollout.access === 'disabled'
                    ? '当前实例已暂停 CLI 接入。仍可查看和撤销已有 Key。'
                    : '当前账号尚未纳入 CLI 试点。仍可查看和撤销已有 Key。'}</p>}
                {rollout?.canIssue && rollout.writes === 'paused' && <p role="status">当前实例已暂停 CLI 写入和在线操作。权限范围不变，读取、撤回和回执查询仍可用。</p>}
                {issued && <section className="account-cli-issued" aria-label="新签发的 CLI Key">
                    <FormField label="CLI Key（仅此处显示）">{props => <Input {...props} value={issued.key} readOnly onFocus={event => event.currentTarget.select()} />}</FormField>
                    <div className="account-cli-inline">
                        <Button size="sm" disabled={copy.busy} onClick={() => void copy.run(() => navigator.clipboard.writeText(issued.key), () => setCopyMessage('已复制'))}>复制 Key</Button>
                        <Button size="sm" onClick={() => { setIssued(null); setCopyMessage(''); }}>隐藏</Button>
                        <span role="status">{copyMessage}</span>
                    </div>
                    {copy.error && <p className="form-error" role="alert">无法访问剪贴板，可选中 Key 手动复制。</p>}
                    <p className="muted">按此站点的安装指引登录并保存 Key。CI 可注入 <code>GLRICH_TOKEN</code>，再用安装指引中的 <code>glrich auth whoami</code> 核对身份。</p>
                </section>}
                {canIssue && <form className="account-cli-form" onSubmit={event => {
                    event.preventDefault();
                    if (!name.trim() || action.busy) return;
                    void action.run(async () => {
                        assertActor(actor, true);
                        return issueCliKey({ name: name.trim(), expiresInDays });
                    }, value => { showKey(value); setName(''); });
                }}>
                    <FormField label="凭据名称">{props => <Input {...props} value={name} maxLength={80} required onChange={event => setName(event.target.value)} />}</FormField>
                    <div className="account-cli-inline">
                        <label>有效期 <select value={expiresInDays} onChange={event => setExpiresInDays(Number(event.target.value))}>
                            <option value="7">7 天</option><option value="30">30 天</option><option value="90">90 天</option>
                        </select></label>
                    </div>
                    <p className="muted">权限跟随当前账号，无需逐项勾选：账号在 Web 上能做的操作，CLI 才能做；工程内另受该工程的角色权限约束，发布、删除、分享等仍由网页审批。</p>
                    <div className="dialog-actions"><Button type="submit" variant="primary" disabled={action.busy || !name.trim()}>签发 Key</Button></div>
                </form>}
                {action.error && !confirm && <p className="form-error" role="alert">{action.error}</p>}
                <section aria-label="已签发的 CLI Key">
                    <h3>已签发的 Key</h3>
                    {keys.loading && <p role="status">正在读取 Key…</p>}
                    {keys.error && <div role="alert">{keys.error} <Button size="sm" onClick={keys.reload}>重试</Button></div>}
                    {keys.data?.length === 0 && <p className="muted">暂无 Key</p>}
                    {keys.data?.map(key => <div className="account-cli-key" key={key.keyId}>
                        <div><strong>{key.name}</strong> <code>…{key.hint}</code><br />
                            <small>跟随账号权限 · {dateLabel(key.expiresAt)} 到期</small></div>
                        <div className="account-cli-inline">
                            <Button size="sm" disabled={!canIssue || action.busy || Date.parse(key.expiresAt) <= Date.now()} onClick={() => { action.setError(''); setConfirm({ key, action: 'rotate' }); }}>轮换</Button>
                            <Button size="sm" disabled={action.busy} onClick={() => { action.setError(''); setConfirm({ key, action: 'revoke' }); }}>撤销</Button>
                        </div>
                    </div>)}
                </section>
            </DialogContent>
        </Dialog>
        {confirm && <Dialog open onOpenChange={open => { if (!open && !action.busy) setConfirm(null); }}>
            <DialogContent title={confirm.action === 'rotate' ? '轮换 CLI Key' : '撤销 CLI Key'} description={`「${confirm.key.name}」的旧 Key 将立即失效。`}>
                {action.error && <p className="form-error" role="alert">{action.error}</p>}
                <div className="dialog-actions">
                    <Button disabled={action.busy} onClick={() => setConfirm(null)}>取消</Button>
                    <Button variant="danger" disabled={action.busy} onClick={completeConfirmation}>{confirm.action === 'rotate' ? '确认轮换' : '确认撤销'}</Button>
                </div>
            </DialogContent>
        </Dialog>}
    </>;
}
