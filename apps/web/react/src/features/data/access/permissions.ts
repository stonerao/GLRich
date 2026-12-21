import { requestData } from '../../../api/client';
import { useAuth } from '../../../app/auth';
import { useResource } from '../useResource';

interface Permission { permissionCode: string; status: number; children?: Permission[] }
function hasManage(nodes: Permission[]): boolean { return nodes.some(node => node.status === 1 && node.permissionCode === 'datamanagement:manage' || hasManage(node.children || [])); }
export function useDataPermissions() {
    const { user } = useAuth(), admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1;
    const permissions = useResource(user?.id || '', signal => requestData<Permission[]>('/organization/role/userPermissions', { params: { userId: user?.id }, signal }), Boolean(user) && !admin);
    return { user, admin, canManage: admin || Boolean(permissions.data && hasManage(permissions.data)), permissions,
        owns: (ownerId?: string | null) => admin || Boolean(ownerId && ownerId === user?.id) };
}
