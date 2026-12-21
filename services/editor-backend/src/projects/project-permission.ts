import type { Project } from './entities/project.entity';

export type ProjectPermission = 'OWNER' | 'EDIT' | 'VIEW' | 'ADMIN';

type Collaborator = {
  targetType?: string;
  targetId?: string;
  permissionType?: ProjectPermission;
  status?: number;
  roleGrantConfirmed?: boolean;
};

export function resolveProjectPermission(
  project: Pick<Project, 'userId' | 'config'>,
  userId: string,
  activeRoleIds: ReadonlySet<string>,
  isSuperAdmin = false,
): ProjectPermission | null {
  if (project.userId === userId) return 'OWNER';

  const entries: Collaborator[] = Array.isArray(project.config?.collaborators)
    ? project.config.collaborators : [];
  const active = entries.filter((item) => item && Number(item.status ?? 1) === 1);
  const direct = active.find((item) => item.targetType === 'USER' && item.targetId === userId);
  if (direct) return direct.permissionType === 'EDIT' ? 'EDIT' : 'VIEW';

  const roles = active.filter((item) => item.targetType === 'ROLE' && item.roleGrantConfirmed === true &&
    typeof item.targetId === 'string' && activeRoleIds.has(item.targetId));
  if (roles.length) return roles.some((item) => item.permissionType === 'EDIT') ? 'EDIT' : 'VIEW';
  return isSuperAdmin ? 'ADMIN' : null;
}
