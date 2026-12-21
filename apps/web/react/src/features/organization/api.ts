import { requestData } from '../../api/client';
export { encryptPassword } from '../../api/password';

export interface Permission { id: string; permissionName: string; permissionCode: string; status: number; children?: Permission[] }
export interface PlatformUser { id: string; username: string; nickname: string; email?: string; status: number; isSuperAdmin?: boolean | number; remark?: string | null; roleNames?: string[]; createTime?: string; accessTimeLimitIds?: string[] }
export interface UserInput { username: string; nickname: string; email: string; remark: string; status: number; isSuperAdmin?: number; password?: string; keyId?: string }
export interface Role { id: string; roleName: string; roleCode: string; description?: string | null; status: number; isSystem?: number; permissionIds?: string[]; createTime?: string }
export interface RoleInput { roleName: string; roleCode: string; description: string; status: number; permissionIds: string[] }
export interface Page<T> { records: T[]; total: number; current: number; size: number; pages: number }
const roleBase = '/organization/role';
async function nested<T>(path: string, config?: Parameters<typeof requestData>[1]): Promise<T> { const result = await requestData<{ data: T }>(path, config); return result.data; }
export const fetchUsers = (params: { page: number; size: number; username?: string; nickname?: string; status?: number }, signal?: AbortSignal) => nested<Page<PlatformUser>>('/user/list', { params, signal });
export const fetchUser = (id: string, signal?: AbortSignal) => nested<PlatformUser>('/user', { params: { id }, signal });
export const createUser = (data: UserInput) => nested<PlatformUser>('/user/create', { method: 'POST', data });
export const updateUser = (id: string, data: UserInput) => requestData('/user/update', { method: 'POST', params: { id }, data });
export const deleteUser = (id: string) => requestData('/user/delete', { method: 'POST', data: { id } });
export const setUserStatus = (ids: string[], enabled: boolean) => requestData('/user/' + (enabled ? 'batchEnable' : 'batchDisable'), { method: 'POST', data: ids });
export const fetchRoles = (params: { page: number; size: number; roleName?: string; status?: number }, signal?: AbortSignal) => nested<Page<Role>>(roleBase + '/list', { params, signal });
export const fetchRole = (id: string, signal?: AbortSignal) => nested<Role>(roleBase + '/detail', { params: { id }, signal });
export const fetchRoleOptions = (signal?: AbortSignal) => nested<Role[]>(roleBase + '/simpleList', { signal });
export const fetchPermissions = (signal?: AbortSignal) => nested<Permission[]>(roleBase + '/permissions', { signal });
export const saveRole = (data: RoleInput, id?: string) => nested<Role>(roleBase + (id ? '/update' : '/add'), { method: 'POST', data: { ...data, ...(id ? { id } : {}) } });
export const deleteRole = (id: string) => requestData(roleBase + '/delete', { method: 'POST', data: { id } });
export const fetchUserRoles = (userId: string, signal?: AbortSignal) => nested<Role[]>(roleBase + '/userRoles', { params: { userId }, signal });
export const assignUserRoles = (userId: string, roleIds: string[]) => requestData(roleBase + '/assignToUser', { method: 'POST', params: { userId }, data: roleIds });
export const resetPassword = (userId: string, newPassword: string, keyId?: string) => requestData('/user/resetPassword', { method: 'POST', data: { userId, newPassword, keyId } });
