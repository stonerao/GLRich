import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { record } from '@w3d/screen-core';
import type { Project } from '../../../../api/projects';
import { resolveNavigationTarget } from './model';
import type { RouteParameters, RouteParameterScope } from '../../subroutes/model';
import { useSubroutes } from '../../subroutes/Context';

import { createPageDataRuntime } from '../../data/runtime';
import { readToken } from '../../../../api/client';

interface NavigationContextValue { requests: ReturnType<typeof createPageDataRuntime>; project: Pick<Project, 'id' | 'pages' | 'pageFolders' | 'projectDataSources'>; pageUid: string; location?: string; locationMode?: 'browser' | 'isolated'; parameterScope?: RouteParameterScope; href: (pageUid: string, params?: RouteParameters) => string; switchPage: (pageUid: string, href?: string) => void | Promise<void>; back?: () => void }
const NavigationContext = createContext<NavigationContextValue | null>(null);
export function PageNavigationProvider({ project, pageUid, location, locationMode, parameterScope, href, onSwitch, back, children }: {
    project: NavigationContextValue['project']; pageUid: string; location?: string; locationMode?: NavigationContextValue['locationMode']; parameterScope?: RouteParameterScope; href: NavigationContextValue['href']; onSwitch: NavigationContextValue['switchPage']; back?: NavigationContextValue['back']; children: ReactNode;
}) {
    const parent = useContext(NavigationContext), actor = readToken();
    const inherited = parent?.project.id === project.id ? parent.requests : undefined;
    const requests = useMemo(() => inherited ?? createPageDataRuntime(true), [inherited, project.id, actor]);
    useEffect(() => {
        if (inherited) return;
        const synchronize = () => {
            const changed = actor !== readToken();
            requests.setVisible(!document.hidden && !changed);
            if (changed) requests.cancelPending('登录身份已变化');
        };
        synchronize();
        document.addEventListener('visibilitychange', synchronize);
        window.addEventListener('storage', synchronize);
        window.addEventListener('focus', synchronize);
        return () => {
            document.removeEventListener('visibilitychange', synchronize);
            window.removeEventListener('storage', synchronize);
            window.removeEventListener('focus', synchronize);
            requests.dispose();
        };
    }, [inherited, requests, actor]);
    const value = useMemo(() => ({ requests, project, pageUid, location, locationMode, parameterScope, href, switchPage: onSwitch, back }), [requests, project, pageUid, location, locationMode, parameterScope, href, onSwitch, back]);
    return <NavigationContext value={value}>{children}</NavigationContext>;
}
export const usePageNavigation = () => useContext(NavigationContext);
export function useActivePageStyle(value: unknown) {
    const navigation = usePageNavigation(), subroutes = useSubroutes(), active = record(value), pageUids = active.pageUids;
    const currentPageUid = active.scope === 'subroute' ? subroutes?.child?.pageUid : navigation?.pageUid;
    const linked = Array.isArray(pageUids);
    const current = Boolean(currentPageUid && linked && pageUids.includes(currentPageUid));
    return { linked, current, style: current ? record(active.style) : {} };
}
export const dataNavigationLocation = (navigation: NavigationContextValue | null) => navigation?.locationMode === 'browser' ? undefined : navigation?.location;
export function useNavigator() {
    const navigation = usePageNavigation(), [error, setError] = useState('');
    const go = async (target: string, mode: 'current' | 'new' = 'current') => {
        try {
            if (!navigation) throw new Error('当前页面没有项目导航上下文');
            const location = navigation.locationMode === 'browser' ? window.location.href : navigation.location || window.location.href;
            const resolved = resolveNavigationTarget(target, navigation.project.pages || [], navigation.href, location);
            if (mode === 'new') window.open(resolved.href, '_blank', 'noopener,noreferrer');
            else if (resolved.pageUid) { if (resolved.pageUid !== navigation.pageUid || resolved.href !== location) await navigation.switchPage(resolved.pageUid, resolved.href); }
            else window.location.assign(resolved.href);
            setError(''); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '导航失败'); return false; }
    };
    return { navigation, error, go };
}
