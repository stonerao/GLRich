import { useEffect, useRef } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Spinner } from '@w3d/ui';

export function LegacyTemplateRoute() {
    const { search, hash } = useLocation();
    const params = new URLSearchParams(search);
    params.set('source', 'USER');
    return <Navigate to={{ pathname: '/glrich/template-market', search: '?' + params.toString(), hash }} replace />;
}

export function LegacyReloadRoute() {
    const navigate = useNavigate(), { key, search, hash } = useLocation();
    const handled = useRef<string | null>(null), index = window.history.state?.idx;
    // 浏览器路由从索引 0 开始记录工作台内导航。直接打开旧地址时回到工作台入口。
    const hasPrevious = typeof index === 'number' && Number.isSafeInteger(index) && index > 0;
    useEffect(() => {
        if (!hasPrevious || handled.current === key) return;
        handled.current = key;
        void navigate(-1);
    }, [hasPrevious, key, navigate]);
    return hasPrevious ? <div className="app-loading"><Spinner showLabel label="正在返回上一页" /></div>
        : <Navigate to={{ pathname: '/glrich', search, hash }} replace />;
}
