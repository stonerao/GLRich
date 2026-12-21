import { useAuth } from '../../app/auth';
import { requestData, readToken } from '../../api/client';
import { useResource } from '../data/useResource';
import type { Permission } from './api';

export interface OrganizationAuthority { userId: string; actor: string; admin: boolean; users: boolean; roles: boolean; ai: boolean }
export function permissionCodes(nodes: Permission[]): Set<string> { return new Set(nodes.flatMap(node => [...(node.status === 1 ? [node.permissionCode] : []), ...permissionCodes(node.children || [])])); }
export function useOrganizationAuthority() {
    const { user } = useAuth(), admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1, permissions = useResource(user?.id || '', signal => requestData<Permission[]>('/organization/role/userPermissions', { params: { userId: user?.id }, signal }), Boolean(user) && !admin), codes = permissionCodes(permissions.data || []);
    return { authority: { userId: user?.id || '', actor: readToken(), admin, users: admin || codes.has('organization:user'), roles: admin || codes.has('organization:role'), ai: admin || codes.has('platform:manage') }, permissions };
}
export function assertActor(actor: string, allowed: boolean) { if (!allowed || readToken() !== actor) throw Error('当前身份或管理权限已变化，请重新打开操作'); }
