import { useAuth } from '../../app/auth';
import { permissionCodes, useOrganizationAuthority } from '../organization/authority';
import type { ComponentCombination } from './api';

export interface CombinationAuthority { userId: string; admin: boolean; manage: boolean }
export function useCombinationAuthority(): CombinationAuthority {
    const { user } = useAuth(), { authority, permissions } = useOrganizationAuthority();
    const admin = authority.admin || user?.username.toLowerCase() === 'admin';
    return { userId: authority.userId, admin, manage: admin || permissionCodes(permissions.data || []).has('componentCombination:manage') };
}
export const canEditCombination = (authority: CombinationAuthority, value: Pick<ComponentCombination, 'createdBy'>) => authority.manage && (authority.admin || Boolean(value.createdBy && value.createdBy === authority.userId));
