import { useState } from 'react';
import { Button, EmptyState } from '@w3d/ui';
import { isRouteErrorResponse, Link, useNavigate, useRouteError } from 'react-router-dom';
import { useAuth } from './auth';
import './error-page.css';

type ErrorStatus = 403 | 404 | 500;
const messages: Record<ErrorStatus, { title: string; description: string }> = {
    403: { title: '无权访问该页面', description: '请联系管理员获取访问权限，或切换账号后重试。' },
    404: { title: '页面不存在', description: '页面可能已移动或不再可用。' },
    500: { title: '暂时无法显示页面', description: '页面遇到问题，请返回首页后重试。' }
};

export function ErrorPage({ status }: { status: ErrorStatus }) {
    const auth = useAuth(), navigate = useNavigate(), [pending, setPending] = useState(false), [error, setError] = useState('');
    const logout = async () => {
        setPending(true); setError('');
        try { await auth.logout(); navigate('/glrich/login', { replace: true }); }
        catch { setError('退出登录请求失败，请重新登录。'); setPending(false); }
    };
    return <main className="app-error-page"><EmptyState title={messages[status].title} description={messages[status].description} icon={<span className="app-error-code">{status}</span>} action={<>
        <div className="app-error-actions"><Button asChild variant="primary"><Link to="/glrich">回到首页</Link></Button>
            {status === 403 && (auth.user ? <Button loading={pending} onClick={() => { void logout(); }}>退出登录</Button> : <Button asChild><Link to="/glrich/login">前往登录</Link></Button>)}</div>
        {error && <p role="alert" className="form-error">{error}</p>}
    </>} /></main>;
}

export function RouteFailure() {
    const error = useRouteError(), status = isRouteErrorResponse(error) && (error.status === 403 || error.status === 404) ? error.status : 500;
    return <ErrorPage status={status} />;
}
