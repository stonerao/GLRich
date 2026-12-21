import { useEffect } from 'react';
import { Outlet, useLocation, useNavigation } from 'react-router-dom';
import { Spinner } from '@w3d/ui';
import { desktopTabs } from '../desktop/tabs';

export function RouteLoading() {
    return <div className="app-loading"><Spinner showLabel label="正在加载页面…" /></div>;
}

export function RouteLayout() {
    const navigation = useNavigation();
    const { pathname } = useLocation();
    useEffect(() => {
        if (!desktopTabs()) return;
        const report = () => desktopTabs()?.report(window, pathname, document.title);
        report();
        const observer = new MutationObserver(report);
        observer.observe(document.head.querySelector('title')!, { childList: true, subtree: true, characterData: true });
        return () => observer.disconnect();
    }, [pathname]);
    return <>
        <Outlet />
        {navigation.state !== 'idle' && <div className="app-route-progress"><Spinner showLabel label="正在切换页面…" /></div>}
    </>;
}
