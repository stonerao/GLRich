import { Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { CircleAlert, PanelLeftClose, PanelLeftOpen, RefreshCw } from 'lucide-react';
import { Button, EmptyState, IconButton, Spinner } from '@w3d/ui';
import { useAuth } from './auth';
import { BugReportEntry } from '../features/bug-reports/Entry';
import { WorkspaceHeaderActions } from './WorkspaceHeaderActions';
import { useSystemSettings } from '../features/settings/store';
import { WorkspacePermissionProvider, useWorkspacePermission } from './permissions';
import { workspaceNavigation } from './workspace-navigation';
import { RouteLoading } from './RouteLoading';
import { desktopAgentAvailable, desktopExtensionsAvailable, desktopTabs, workspaceHref } from '../desktop/tabs';

export function WorkspaceShell() {
    return <WorkspacePermissionProvider><WorkspaceShellContent /></WorkspacePermissionProvider>;
}

export function WorkspaceLanding() {
    const permission = useWorkspacePermission(), { search, hash } = useLocation();
    if (permission.loading) return <div className="app-loading"><Spinner showLabel label="正在选择工作区入口…" /></div>;
    if (permission.error) return <EmptyState title="无法打开工作区" description={permission.error}
        action={permission.identityChanged ? undefined : <Button onClick={permission.retry}>重试读取权限</Button>} />;
    const destination = workspaceNavigation.find(entry => entry.permissions.some(code => permission.allows(code)));
    return <Navigate to={{ pathname: destination?.path || '/glrich/datamanagement', search, hash }} replace />;
}

function WorkspaceShellContent() {
    const settings = useSystemSettings(), [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 760px)').matches);
    const auth = useAuth();
    const permission = useWorkspacePermission();
    const location = useLocation();
    const isReleases = /^\/glrich\/releases(?:\/|$)/.test(location.pathname), isShares = /^\/glrich\/shares(?:\/|$)/.test(location.pathname);
    const current = workspaceNavigation.find(entry => entry.path === location.pathname || entry.related?.test(location.pathname));
    useEffect(() => { document.title = 'GLRich · 可视化工作台'; }, []);
    useEffect(() => {
        if (window.matchMedia('(max-width: 760px)').matches) setCollapsed(true);
    }, [location.pathname]);
    const visible = permission.identityChanged ? [] : workspaceNavigation.filter(entry =>
        (!entry.desktop || desktopExtensionsAvailable()) && (!entry.desktopAgent || desktopAgentAvailable()) && (entry.shared || entry.permissions.some(code => permission.allows(code))));
    return <div className="workspace-shell" data-nav-collapsed={collapsed || undefined} data-nav-hidden={collapsed && settings.asideAllCollapsed || undefined}>
        <aside className="workspace-navigation" id="workspace-navigation">
            <div className="workspace-brand">{permission.identityChanged ? <span className="brand-mark">GL<span>Rich</span></span> : <Link to="/glrich" className="brand-mark">GL<span>Rich</span></Link>}<IconButton label="折叠工作区菜单" variant="ghost" onClick={() => setCollapsed(true)}><PanelLeftClose size={16} /></IconButton></div>
            <nav aria-label="工作区导航"><p className="nav-label">工作区</p>
                {permission.loading && <p className="workspace-nav-permission-status" role="status">正在读取导航权限…</p>}
                {permission.error && <div className="workspace-nav-permission-error" role="alert" aria-label={permission.identityChanged ? permission.error : undefined}><span>{permission.identityChanged ? permission.error : '导航权限读取失败'}</span>{permission.identityChanged ? <CircleAlert size={15} aria-hidden="true" /> : <IconButton label="重试读取导航权限" variant="ghost" onClick={permission.retry}><RefreshCw size={15} /></IconButton>}</div>}
                {visible.map(({ path, label, icon: Icon, related, desktop }) => <NavLink key={path} to={path} onClick={desktop ? event => {
                    event.preventDefault(); desktopTabs()?.open(workspaceHref(path), label);
                } : undefined} className={({ isActive, isPending }) => isPending ? 'pending' : isActive || related?.test(location.pathname) ? 'active' : undefined}><Icon size={17} />{label}</NavLink>)}
            </nav>
            <div className="navigation-bottom"><BugReportEntry route={location.pathname + location.search + location.hash} allowed={Boolean(auth.user) && !permission.identityChanged} /><span className="muted">GLRich Workspace</span>
                {import.meta.env.DEV && <Link to="/ui">组件状态页</Link>}</div>
        </aside>
        <div className="workspace-main">
            <header className="workspace-topbar">
                <IconButton label={collapsed ? '展开工作区菜单' : '折叠工作区菜单'} aria-expanded={!collapsed} aria-controls="workspace-navigation" variant="ghost" onClick={() => setCollapsed(value => !value)}>{collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</IconButton><span className="breadcrumb">工作空间 <span>/</span> {isReleases ? '项目版本管理' : isShares ? '发布与分享' : current?.label || '项目中枢'}</span>
                <WorkspaceHeaderActions />
            </header>
            <Suspense fallback={<RouteLoading />}><Outlet /></Suspense>
        </div>
    </div>;
}
