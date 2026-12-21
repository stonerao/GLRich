import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { readToken, requestData } from '../api/client';
import { useAuth } from './auth';
import { useResource } from '../features/data/useResource';
import type { Permission } from '../features/organization/api';
import { assertActor, permissionCodes } from '../features/organization/authority';

interface WorkspacePermission {
    actor: string;
    allows: (code: string) => boolean;
    identityChanged: boolean;
    loading: boolean;
    error: string;
    retry: () => void;
}
const WorkspacePermissionContext = createContext<WorkspacePermission | null>(null);

function WorkspacePermissionScope({ userId, admin, children }: { userId: string; admin: boolean; children: ReactNode }) {
    const [actor] = useState(readToken);
    const [, refreshIdentity] = useState(0);
    useEffect(() => {
        const sync = () => refreshIdentity(value => value + 1);
        window.addEventListener('storage', sync); window.addEventListener('focus', sync);
        return () => { window.removeEventListener('storage', sync); window.removeEventListener('focus', sync); };
    }, []);
    const result = useResource('workspace-permissions:' + userId, async signal => {
        assertActor(actor, true);
        const value = await requestData<Permission[]>('/organization/role/userPermissions', { params: { userId }, signal });
        assertActor(actor, true);
        return value;
    }, Boolean(userId) && !admin);
    const codes = permissionCodes(result.data || []), identityChanged = !actor || readToken() !== actor;
    return <WorkspacePermissionContext value={{
        actor,
        allows: code => Boolean(actor) && readToken() === actor && (admin || codes.has(code)),
        identityChanged,
        loading: !identityChanged && !admin && result.loading,
        error: identityChanged ? '登录状态已变化，请重新登录或刷新工作台。' : admin ? '' : result.error,
        retry: result.reload
    }}>{children}</WorkspacePermissionContext>;
}

export function WorkspacePermissionProvider({ children }: { children: ReactNode }) {
    const { user } = useAuth(), admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1;
    return <WorkspacePermissionScope key={user?.id} userId={user?.id || ''} admin={admin}>{children}</WorkspacePermissionScope>;
}

export function useWorkspacePermission() {
    const context = useContext(WorkspacePermissionContext);
    if (!context) throw Error('工作区权限作用域缺失');
    return context;
}
