import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Spinner } from '@w3d/ui';
import { UserRound } from 'lucide-react';
import { ApiError, readToken, requestData, writeToken } from '../api/client';
import { encryptPassword } from '../api/password';
import './standalone-auth.css';

interface RuntimeUser { id: string; username: string; nickname?: string }

export function StandaloneAuth({ apiBaseUrl, token, onTokenChange }: { apiBaseUrl: string; token: string; onTokenChange: (token: string) => void }) {
    const [open, setOpen] = useState(false), [username, setUsername] = useState(''), [password, setPassword] = useState('');
    const [user, setUser] = useState<RuntimeUser | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const active = useRef<AbortController | null>(null);
    useEffect(() => () => active.current?.abort(), []);
    useEffect(() => {
        if (!token) { setUser(null); return; }
        const controller = new AbortController();
        void requestData<RuntimeUser>('/user/current', { baseURL: apiBaseUrl, signal: controller.signal }).then(value => {
            if (!controller.signal.aborted && readToken() === token) { setUser(value); setError(''); }
        }).catch(reason => {
            if (controller.signal.aborted || readToken() !== token) return;
            setUser(null);
            if (reason instanceof ApiError && (reason.status === 401 || reason.code === 401)) {
                writeToken(''); onTokenChange(''); setError('登录状态已失效，请重新连接。');
            } else setError(reason instanceof Error ? reason.message : '无法连接业务服务');
        });
        return () => controller.abort();
    }, [apiBaseUrl, token, onTokenChange]);
    const close = () => { active.current?.abort(); active.current = null; setBusy(false); setPassword(''); setOpen(false); };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const name = username.trim();
        if (!name) { setError('请输入账号'); return; }
        const controller = new AbortController(), actor = readToken(); active.current = controller; setBusy(true); setError('');
        try {
            const options = { baseURL: apiBaseUrl, signal: controller.signal, headers: { Authorization: '' } };
            const encrypted = await encryptPassword(password, options);
            const response = await requestData<{ token: string; userInfo: RuntimeUser }>('/auth/login', {
                ...options, method: 'POST', data: { username: name, password: encrypted.encrypted, keyId: encrypted.keyId, traceId: 'runtime-login-' + crypto.randomUUID() }
            });
            if (controller.signal.aborted || readToken() !== actor) return;
            if (!response.token || !response.userInfo?.id) throw Error('登录响应缺少账号或凭据');
            writeToken(response.token); onTokenChange(response.token); setUser(response.userInfo); setPassword(''); setOpen(false);
        } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '登录失败'); }
        finally { if (active.current === controller) { active.current = null; setBusy(false); } }
    };
    const disconnect = () => { active.current?.abort(); writeToken(''); onTokenChange(''); setUser(null); setPassword(''); setError(''); setOpen(false); };
    return <><div className="standalone-auth-launcher"><Button size="sm" variant="secondary" onClick={() => setOpen(true)}><UserRound size={15} />{token ? '业务账号' : '连接业务账号'}</Button></div>
        <Dialog open={open} onOpenChange={next => { if (next) setOpen(true); else close(); }}><DialogContent title="业务账号" description="连接业务服务后可读取需要授权的数据。">
            <p className="standalone-auth-address">服务地址：{apiBaseUrl}</p>
            {token ? <><p>{user ? '当前账号：' + (user.nickname || user.username) : '已保存业务账号凭据'}</p>{error && <p role="alert" className="form-error">{error}</p>}<div className="dialog-actions"><Button onClick={close}>关闭</Button><Button onClick={disconnect}>断开连接</Button></div></> :
                <form onSubmit={event => { void submit(event); }}><FormField label="账号">{props => <Input {...props} autoComplete="username" required value={username} disabled={busy} onChange={event => setUsername(event.target.value)} />}</FormField>
                    <FormField label="密码">{props => <Input {...props} type="password" autoComplete="current-password" required value={password} disabled={busy} onChange={event => setPassword(event.target.value)} />}</FormField>
                    {error && <p role="alert" className="form-error">{error}</p>}<div className="dialog-actions"><Button disabled={busy} onClick={close}>取消</Button><Button type="submit" variant="primary" disabled={busy}>{busy ? <Spinner label="连接中" /> : '连接'}</Button></div></form>}
        </DialogContent></Dialog></>;
}
