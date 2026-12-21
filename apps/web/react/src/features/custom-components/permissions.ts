import { requestData } from '../../api/client';
import { useAuth } from '../../app/auth';
import { useResource } from '../data/useResource';
import type { CustomComponent } from './source';

interface Permission { permissionCode: string; status: number; children?: Permission[] }
export interface CustomAuthority { canManage: boolean; userId: string; admin: boolean }
export const canEditCustom = (authority: CustomAuthority, component: CustomComponent) => authority.canManage && (authority.admin || Boolean(component.createdBy && component.createdBy === authority.userId));
const hasManage = (nodes: Permission[]): boolean => nodes.some(node => node.status === 1 && node.permissionCode === 'customComponent:manage' || hasManage(node.children || []));
export function useCustomAuthority(): CustomAuthority {
    const { user } = useAuth(), admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1;
    const permissions = useResource(user?.id || '', signal => requestData<Permission[]>('/organization/role/userPermissions', { params: { userId: user?.id }, signal }), Boolean(user) && !admin);
    return { userId: user?.id || '', admin, canManage: admin || Boolean(permissions.data && hasManage(permissions.data)) };
}
