import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { ProjectsService } from '../projects/projects.service';
import { UsersService } from '../users/users.service';
import { getModelUploadLimits } from './upload/limits';
import { TemplateAssetUseService, type TemplateAssetUseReference } from '../projects/template-asset-use.service';
import type { EntityManager } from 'typeorm';

export type ModelPrincipal = {
  id: string;
  username?: string;
  isSuperAdmin?: number | boolean;
  isLocalDevAuth?: boolean;
};

export const PUBLIC_MODEL_WRITE_PERMISSION = 'resource:model:public:write';

@Injectable()
export class ModelAccessService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly permissions: PermissionsService,
    private readonly users: UsersService,
    private readonly templateAssets: TemplateAssetUseService,
  ) {}

  async canWritePublic(principal: ModelPrincipal): Promise<boolean> {
    const user = principal.isLocalDevAuth
      ? principal
      : await this.users.findById(principal.id);
    if (!user) return false;
    if (this.permissions.isSuperAdmin(user)) return true;
    return (
      await this.permissions.getUserPermissionCodes(principal.id)
    ).includes(PUBLIC_MODEL_WRITE_PERMISSION);
  }

  async assertRead(
    principal: ModelPrincipal | undefined,
    scope: string,
    projectId?: string,
    manager?: EntityManager,
  ) {
    if (scope === 'public') return;
    if (!principal) throw new UnauthorizedException('请先登录');
    await this.projects.findOneAccessibleByUser(
      String(projectId || ''),
      principal.id,
      manager,
    );
  }

  async assertAssetRead(
    principal: ModelPrincipal | undefined,
    scope: string,
    projectId: string,
    reference: TemplateAssetUseReference | null,
    releasePins: string[],
    manager?: EntityManager,
  ) {
    try {
      await this.assertRead(principal, scope, projectId, manager);
    } catch (error) {
      if (
        !(error instanceof NotFoundException) ||
        !principal ||
        !reference ||
        !(await this.templateAssets.canUse(
          principal.id,
          reference,
          releasePins,
          (project, userId) => this.projects.getCurrentUserPermission(project, userId, false, manager),
          manager,
        ))
      )
        throw error;
    }
  }

  async assertWrite(
    principal: ModelPrincipal,
    scope: string,
    projectId?: string,
    manager?: EntityManager,
  ) {
    if (scope === 'public') {
      if (!(await this.canWritePublic(principal)))
        throw new ForbiddenException('没有公共模型库管理权限');
      return;
    }
    const project = await this.projects.findOneAccessibleByUser(
      String(projectId || ''),
      principal.id,
      manager,
    );
    if (!(await this.projects.canEditProject(project, principal.id, manager, Boolean(manager?.queryRunner?.isTransactionActive))))
      throw new ForbiddenException('没有项目编辑权限');
  }

  async capabilities(
    principal: ModelPrincipal,
    scope: string,
    projectId?: string,
  ) {
    const project =
      scope === 'public'
        ? null
        : await this.projects.findOneAccessibleByUser(
            String(projectId || ''),
            principal.id,
          );
    return {
      principalId: principal.id,
      scope,
      projectId: project?.id || '__public__',
      projectName: project?.name || '公共模型库',
      canWrite: project
        ? await this.projects.canEditProject(project, principal.id)
        : await this.canWritePublic(principal),
      ...getModelUploadLimits(),
    };
  }
}
