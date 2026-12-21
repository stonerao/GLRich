import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { ProjectsService } from '../projects/projects.service';
import { UsersService } from '../users/users.service';
import type { ModelPrincipal } from '../models/access.service';
import { TemplateAssetUseService, type TemplateAssetUseReference } from '../projects/template-asset-use.service';
import type { EntityManager } from 'typeorm';

export type ResourcePrincipal = ModelPrincipal;
export const PUBLIC_RESOURCE_WRITE_PERMISSION = 'resource:public:write';

@Injectable()
export class ResourceAccessService {
  constructor(
    private readonly projects: ProjectsService,
    private readonly permissions: PermissionsService,
    private readonly users: UsersService,
    private readonly templateAssets: TemplateAssetUseService,
  ) {}

  async assertRead(
    principal: ResourcePrincipal | undefined,
    scope: string,
    projectId: string,
    manager?: EntityManager,
  ) {
    if (scope === 'public') return;
    if (!principal) throw new UnauthorizedException('请先登录');
    await this.projects.findOneAccessibleByUser(
      projectId,
      principal.id,
      manager,
    );
  }

  async assertAssetRead(
    principal: ResourcePrincipal | undefined,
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
    principal: ResourcePrincipal | undefined,
    scope: string,
    projectId: string,
    manager?: EntityManager,
  ) {
    if (!principal) throw new UnauthorizedException('请先登录');
    if (scope === 'public') {
      const user = principal.isLocalDevAuth
        ? principal
        : await this.users.findById(principal.id);
      if (user && this.permissions.isSuperAdmin(user)) return;
      if (
        user &&
        (await this.permissions.getUserPermissionCodes(principal.id)).includes(
          PUBLIC_RESOURCE_WRITE_PERMISSION,
        )
      )
        return;
      throw new ForbiddenException('没有公共资源库管理权限');
    }
    const project = await this.projects.findOneAccessibleByUser(
      projectId,
      principal.id,
      manager,
    );
    if (!(await this.projects.canEditProject(project, principal.id, manager, Boolean(manager?.queryRunner?.isTransactionActive))))
      throw new ForbiddenException('没有项目编辑权限');
  }

  async capabilities(
    principal: ResourcePrincipal,
    scope: 'public' | 'project',
    projectId: string,
  ) {
    await this.assertRead(principal, scope, projectId);
    try {
      await this.assertWrite(principal, scope, projectId);
      return { canWrite: true };
    } catch (error) {
      if (error instanceof ForbiddenException) return { canWrite: false };
      throw error;
    }
  }
}
