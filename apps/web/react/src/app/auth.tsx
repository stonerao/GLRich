import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ApiError, onWorkspaceSessionRejected, readToken, requestData, writeToken } from '../api/client';
import { encryptPassword } from '../api/password';
import { Button, EmptyState, Spinner } from '@w3d/ui';

interface User { id: string; username: string; nickname?: string; email?: string; avatar?: string; isSuperAdmin?: boolean | number }
interface AuthState {
    user: User | null;
    loading: boolean;
    error: string;
    retry: () => void;
    login: (username: string, password: string) => Promise<void>;
    register: (username: string, email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('AuthProvider 缺失');
    return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(Boolean(readToken()));
    const [error, setError] = useState(''), [revision, refresh] = useState(0);
    const verified = useRef<{ token: string; revision: number } | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        let checking = false;
        const verify = async (foreground: boolean) => {
            if (checking) return;
            const ownedToken = readToken();
            if (!ownedToken) { setLoading(false); setError(''); return; }
            if (foreground && verified.current?.token === ownedToken && verified.current.revision === revision) return;
            checking = true;
            if (foreground) { setLoading(true); setError(''); }
            try {
                const value = await requestData<User>('/user/current', { signal: controller.signal });
                if (controller.signal.aborted || readToken() !== ownedToken) return;
                if (foreground || verified.current?.token !== ownedToken) {
                    verified.current = { token: ownedToken, revision };
                    setUser(value);
                    setError('');
                }
            } catch (reason) {
                if (controller.signal.aborted || readToken() !== ownedToken) return;
                if (reason instanceof ApiError && (reason.status === 401 || reason.code === 401)) {
                    verified.current = null;
                    writeToken('');
                    setUser(null);
                } else if (foreground) {
                    setError(reason instanceof Error ? reason.message : '读取登录状态失败');
                }
            } finally {
                checking = false;
                if (foreground && !controller.signal.aborted && (!readToken() || readToken() === ownedToken)) setLoading(false);
            }
        };
        // 业务接口可能因独立凭证返回 401，由当前用户接口确认工作台会话是否失效。
        const unsubscribe = onWorkspaceSessionRejected(() => { void verify(false); });
        void verify(true);
        return () => { unsubscribe(); controller.abort(); };
    }, [revision]);
    const authenticate = async (action: 'login' | 'register', fields: { username: string; email?: string }, password: string) => {
        const actor = readToken();
        const checkIdentity = () => { if (readToken() !== actor) throw Error('登录状态已变化，请重新操作'); };
        const passwordEnvelope = await encryptPassword(password);
        checkIdentity();
        const response = await requestData<{ token: string; userInfo: User }>('/auth/' + action, {
            method: 'POST', data: { ...fields, password: passwordEnvelope.encrypted, keyId: passwordEnvelope.keyId, traceId: action + '-' + crypto.randomUUID() }
        });
        checkIdentity();
        if (typeof response?.token !== 'string' || !response.token || !response.userInfo?.id) throw Error('会话回执不完整，请重新登录');
        verified.current = { token: response.token, revision }; writeToken(response.token); setUser(response.userInfo); setError(''); setLoading(false);
    };
    const logout = async () => {
        const ownedToken = readToken();
        try { await requestData('/auth/logout', { method: 'POST' }); }
        finally {
            verified.current = null;
            if (readToken() === ownedToken) { writeToken(''); setUser(null); setError(''); setLoading(false); }
            else { setUser(null); setError(''); setLoading(Boolean(readToken())); refresh(value => value + 1); }
        }
    };
    return <AuthContext value={{
        user, loading, error, logout, retry: () => refresh(value => value + 1),
        login: (username, password) => authenticate('login', { username }, password),
        register: (username, email, password) => authenticate('register', { username, email }, password)
    }}>{children}</AuthContext>;
}

export function RequireAuth({ children }: { children: ReactNode }) {
    const auth = useAuth();
    const location = useLocation();
    if (auth.loading) return <div className="app-loading"><Spinner showLabel label="读取登录状态" /></div>;
    if (auth.error) return <EmptyState title="暂时无法连接工作台" description={auth.error} action={<Button onClick={auth.retry}>重试连接</Button>} />;
    if (!auth.user) return <Navigate to="/glrich/login" replace state={{ from: location.pathname + location.search + location.hash }} />;
    return children;
}
