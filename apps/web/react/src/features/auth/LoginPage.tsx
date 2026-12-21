import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button, Checkbox, FormField, Input, Spinner } from '@w3d/ui';
import { useAuth } from '../../app/auth';
import { editorStorageKey, readEditorStorage, removeEditorStorage } from '../../shared/editor-storage';

const rememberedAccountKey = editorStorageKey('rememberedAccount');

function loginDestination(state: unknown): string {
    const from = state && typeof state === 'object' && 'from' in state ? state.from : undefined;
    if (typeof from !== 'string' || !from.startsWith('/')) return '/glrich';
    try {
        const base = window.location.origin, target = new URL(from, base);
        if (target.origin === base && target.pathname.replace(/\/+$/, '').toLowerCase() !== '/glrich/login') return target.pathname + target.search + target.hash;
    } catch { /* 无法解析的历史地址回到工作台。 */ }
    return '/glrich';
}

export function LoginPage() {
    const auth = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [username, setUsername] = useState(() => readEditorStorage('rememberedAccount') || '');
    const [rememberAccount, setRememberAccount] = useState(Boolean(username));
    const [registering, setRegistering] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const destination = loginDestination(location.state);
    if (auth.user) return <Navigate to={destination} replace />;
    const switchMode = () => {
        setRegistering(value => !value);
        setPassword('');
        setConfirmation('');
        setError('');
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        setError('');
        if (registering && password !== confirmation) { setError('两次输入的密码不一致'); return; }
        const account = username.trim();
        setBusy(true);
        try {
            if (registering) await auth.register(account, email.trim(), password);
            else await auth.login(account, password);
            if (!registering && rememberAccount) localStorage.setItem(rememberedAccountKey, account);
            else removeEditorStorage('rememberedAccount');
            navigate(destination, { replace: true });
        } catch (reason) { setError(reason instanceof Error ? reason.message : registering ? '注册失败' : '登录失败'); }
        finally { setBusy(false); }
    };
    return <main className="login-page">
        <section className="login-form-panel"><form onSubmit={submit}>
            <div className="brand-mark">GL<span>Rich</span></div>
            <h1>{registering ? '注册账号' : '登录工作台'}</h1>
            <p className="muted">{registering ? '创建账号后可直接进入工作台' : '使用你的账号继续创作'}</p>
            <FormField label="账号">{props => <Input {...props} name="username" autoComplete="username" value={username} readOnly={busy}
                required pattern={registering ? '[A-Za-z0-9_]{3,50}' : undefined} title={registering ? '3–50 个字母、数字或下划线' : undefined}
                onChange={event => setUsername(event.target.value)} />}</FormField>
            {registering && <FormField label="邮箱">{props => <Input {...props} name="email" type="email" autoComplete="email" value={email} disabled={busy}
                required onChange={event => setEmail(event.target.value)} />}</FormField>}
            <FormField label="密码">{props => <Input {...props} name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'}
                value={password} required readOnly={busy} minLength={registering ? 6 : undefined} maxLength={registering ? 100 : undefined}
                onChange={event => setPassword(event.target.value)} />}</FormField>
            {registering ? <>
                <p className="muted login-password-hint">6–100 个字符，包含大写字母、小写字母和数字。</p>
                <FormField label="确认密码">{props => <Input {...props} name="confirmPassword" type="password" autoComplete="new-password" value={confirmation}
                    readOnly={busy} required onChange={event => setConfirmation(event.target.value)} />}</FormField>
            </> : <label className="login-remember"><Checkbox aria-label="记住账号" checked={rememberAccount} disabled={busy} onCheckedChange={value => setRememberAccount(value === true)} />记住账号</label>}
            {error && <p role="alert" className="form-error">{error}</p>}
            <Button type="submit" variant="primary" size="lg" disabled={busy} className="login-submit">
                {busy ? <Spinner /> : registering ? '注册并进入' : '进入工作台'}<ArrowRight size={16} /></Button>
            <Button variant="ghost" size="sm" className="login-mode" disabled={busy} onClick={switchMode}>{registering ? '返回登录' : '注册账号'}</Button>
        </form></section>
    </main>;
}
