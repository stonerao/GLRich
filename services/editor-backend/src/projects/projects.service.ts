import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ModuleRef } from '@nestjs/core';
import { In, Repository, type EntityManager } from 'typeorm';
import { Project } from './entities/project.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { Role } from '../roles/entities/role.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { collectUnreferencedProjectReleases, removeProjectDraft } from './deletion';
import { TemplateAssetUseService } from './template-asset-use.service';
import { assertPageLocksAllowProjectType, preservePageLocks } from './page-lock';
import { commitProjectDraft, configUpdate, type ConfigPatch, type DraftUpdate } from './project-draft';
import { resolveProjectPermission, type ProjectPermission } from './project-permission';
import { legacyPagePatches, loadStoredPages, readEditorProject, readProjectSummaries, type ProjectListCandidate, type EditorProject, type EditorProjection } from './project-projection';

const NO_ROLE_GRANTS: ReadonlySet<string> = new Set();

type ProjectListOwner = Pick<User, 'id' | 'username' | 'nickname' | 'email'>;
type ProjectSummarySelection<T> = { ids: string[]; context: T };
@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    private readonly moduleRef: ModuleRef,
  ) {}

  async findAllByUser(userId: string) {
    const projects = await this.projectRepository.find({
      where: { userId },
    });
    return this.sortByUpdatedAtDesc(projects.filter((project) => !project.config?.templateSource));
  }

  async findAllAccessibleByUser(userId: string) {
    const projects = await this.projectRepository.find();
    const roleIds = await this.roleIdsForProjects(projects, userId);

    return this.sortByUpdatedAtDesc(
      projects.filter(
        (project) => !project.config?.templateSource && this.getPermissionForRoles(project, userId, false, roleIds) !== null,
      ),
    );
  }

  async findAllVisibleByUser(userId: string, isSuperAdmin = false) {
    if (isSuperAdmin) {
      return this.findAll();
    }

    return this.findAllAccessibleByUser(userId);
  }

  async findVisibleSummariesByUser(userId: string, isSuperAdmin = false, projectIds?: string[]) {
    if (projectIds?.length === 0) return [];
    const rows = await readProjectSummaries(this.projectRepository, false, projectIds);
    const roleIds = await this.roleIdsForProjects(rows, userId);
    return this.visibleSummaries(rows, userId, isSuperAdmin, roleIds);
  }

  async readVisibleSummaryPage<T>(
    userId: string,
    isSuperAdmin: boolean,
    selectPage: (
      projects: ProjectListCandidate[],
      owners: Map<string, ProjectListOwner>,
      permissionFor: (project: ProjectListCandidate) => ProjectPermission | null,
      manager: EntityManager,
    ) => ProjectSummarySelection<T> | Promise<ProjectSummarySelection<T>>,
  ) {
    // 两次读取共用快照，避免期间权限或排序字段变化导致页面内容错位。
    return this.projectRepository.manager.transaction(
      'REPEATABLE READ',
      async (manager) => {
        const repository = manager.getRepository(Project);
        const summaries = await readProjectSummaries(repository, true);
        const roleIds = await this.roleIdsForProjects(summaries, userId, manager);
        const permissionFor = (project: ProjectListCandidate) =>
          this.getPermissionForRoles(project, userId, isSuperAdmin, roleIds);
        const candidates = this.visibleSummaries(summaries, userId, isSuperAdmin, roleIds);
        const ownerIds = [...new Set(candidates.map((project) => project.userId))];
        const owners = ownerIds.length
          ? await manager.getRepository(User).find({
              where: { id: In(ownerIds) },
              select: { id: true, username: true, nickname: true, email: true },
            })
          : [];
        const selection = await selectPage(
          candidates,
          new Map(owners.map((owner) => [owner.id, owner])),
          permissionFor,
          manager,
        );
        const rows = selection.ids.length
          ? await readProjectSummaries(repository, false, selection.ids)
          : [];
        const byId = new Map(rows.map((project) => [project.id, project]));
        return {
          projects: selection.ids.map((id) => byId.get(id)!),
          context: selection.context,
        };
      },
    );
  }

  private visibleSummaries<T extends ProjectListCandidate>(
    rows: T[],
    userId: string,
    isSuperAdmin: boolean,
    roleIds: ReadonlySet<string>,
  ) {
    return this.sortByUpdatedAtDesc(
      rows.filter(
        (project) =>
          !project.config?.templateSource &&
          (isSuperAdmin || this.getPermissionForRoles(project, userId, false, roleIds) !== null),
      ),
    );
  }

  async findAll() {
    const projects = await this.projectRepository.find();
    return this.sortByUpdatedAtDesc(projects.filter((project) => !project.config?.templateSource));
  }

  async findAccessSummary(id: string, manager?: EntityManager) {
    const [project] = await readProjectSummaries(manager?.getRepository(Project) ?? this.projectRepository, true, [id]);
    return project ?? null;
  }

  async findOneByIdAndUser(id: string, userId: string, manager?: EntityManager) {
    const project = await (manager?.getRepository(Project) ?? this.projectRepository).findOne({
      where: { id, userId },
    });

    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    return project;
  }

  async findOneAccessibleByUser(
    id: string,
    userId: string,
    manager?: EntityManager,
  ) {
    const repository = manager
      ? manager.withRepository(this.projectRepository)
      : this.projectRepository;
    const project = await repository.findOne({
      where: { id },
    });

    if (!project || !(await this.getCurrentUserPermission(project, userId, false, manager))) {
      throw new NotFoundException('项目不存在');
    }

    return project;
  }

  async findOwnedPublicationSource(
    id: string,
    userId: string,
    createdBy: string,
    manager?: EntityManager,
  ) {
    const repository = manager
      ? manager.withRepository(this.projectRepository)
      : this.projectRepository;
    const project = await repository.findOne({ where: { id } });
    if (project ? project.userId !== userId : createdBy !== userId) {
      throw new NotFoundException('项目不存在');
    }
    return project;
  }
  async withLockedProject<T>(
    id: string,
    operation: (project: Project, manager: EntityManager) => Promise<T>,
    isolation?: 'READ COMMITTED',
  ): Promise<T> {
    const run = async (manager: EntityManager) => {
      const project = await manager
        .getRepository(Project)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!project) throw new NotFoundException('项目不存在');
      return operation(project, manager);
    };
    return isolation
      ? this.projectRepository.manager.transaction(isolation, run)
      : this.projectRepository.manager.transaction(run);
  }

  async findOneVisibleByUser(id: string, userId: string, isSuperAdmin = false) {
    if (!isSuperAdmin) {
      return this.findOneAccessibleByUser(id, userId);
    }

    const project = await this.projectRepository.findOne({
      where: { id },
    });

    if (!project) {
      throw new NotFoundException('项目不存在');
    }

    return project;
  }

  async findEditorProject(id: string, userId: string, isSuperAdmin: boolean, selection?: EditorProjection, manager?: EntityManager) {
    const repository = manager?.getRepository(Project) ?? this.projectRepository;
    const project: EditorProject | null = selection
      ? await readEditorProject(repository, id, selection)
      : await repository.findOne({ where: { id } });
    const permission = project && await this.getCurrentUserPermission(project, userId, isSuperAdmin, manager);
    if (!project || !permission) throw new NotFoundException('项目不存在');
    await loadStoredPages(repository, project);
    return { project, permission };
  }

  private getPermissionForRoles(
    project: Pick<Project, 'userId' | 'config'>,
    userId: string,
    isSuperAdmin = false,
    roleIds: ReadonlySet<string> = NO_ROLE_GRANTS,
  ): ProjectPermission | null {
    return resolveProjectPermission(project, userId, roleIds, isSuperAdmin);
  }

  async getCurrentUserPermission(
    project: Pick<Project, 'userId' | 'config'>,
    userId: string,
    isSuperAdmin = false,
    manager: EntityManager = this.projectRepository.manager,
    lockMembership = false,
  ): Promise<ProjectPermission | null> {
    const direct = this.getPermissionForRoles(project, userId);
    if (direct) return direct;
    const roleIds = await this.roleIdsForProjects([project], userId, manager, lockMembership);
    return this.getPermissionForRoles(project, userId, isSuperAdmin, roleIds);
  }

  async canEditProject(
    project: Pick<Project, 'userId' | 'config'>,
    userId: string,
    manager?: EntityManager,
    lockMembership = false,
  ) {
    if (project.config?.templateSource) return false;
    const permission = await this.getCurrentUserPermission(project, userId, false, manager, lockMembership);
    return permission === 'OWNER' || permission === 'EDIT';
  }

  private async roleIdsForProjects(
    projects: Array<Pick<Project, 'config'>>,
    userId: string,
    manager: EntityManager = this.projectRepository.manager,
    lockMembership = false,
  ): Promise<ReadonlySet<string>> {
    const grantedRoleIds = [...new Set(projects.flatMap((project) =>
      Array.isArray(project.config?.collaborators) ? project.config.collaborators.filter((item: any) =>
        item?.targetType === 'ROLE' && item.roleGrantConfirmed === true && Number(item.status ?? 1) === 1 && typeof item.targetId === 'string',
      ).map((item: any) => item.targetId as string) : [],
    ))];
    if (!grantedRoleIds.length) return NO_ROLE_GRANTS;
    const query = manager.getRepository(UserRole).createQueryBuilder('membership')
      .innerJoin(Role, 'role', 'role.id = membership.roleId AND role.status = :status', { status: 1 })
      .select('membership.roleId', 'roleId')
      .where('membership.userId = :userId', { userId })
      .andWhere('membership.roleId IN (:...roleIds)', { roleIds: grantedRoleIds });
    if (lockMembership) query.setLock('pessimistic_read');
    const roles = await query.getRawMany<{ roleId: string }>();
    return new Set(roles.map((item) => item.roleId));
  }

  async create(userId: string, dto: CreateProjectDto, projectId?: string, manager?: EntityManager) {
    const repository = manager?.getRepository(Project) ?? this.projectRepository;
    const project = repository.create({
      ...(projectId ? { id: projectId } : {}),
      name: dto.name,
      description: dto.description ?? null,
      config: dto.config ?? null,
      projectType: dto.projectType ?? '2d',
      userId,
      draftUpdatedAt: (dto as any).draftUpdatedAt ?? null,
      publishTime: (dto as any).publishTime ?? null,
      currentPublishedReleaseId: (dto as any).currentPublishedReleaseId ?? null,
      latestReleaseId: (dto as any).latestReleaseId ?? null,
    });

    return await repository.save(project);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateProjectDto,
    expectedRevision?: number,
  ) {
    return this.withLockedProject(id, (project, manager) =>
      this.updateInTransaction(manager, project, userId, dto, expectedRevision),
    );
  }

  async updateInTransaction(
    manager: EntityManager,
    project: Project,
    userId: string,
    dto: UpdateProjectDto,
    expectedRevision?: number,
  ) {
    if (project.config?.templateSource) {
      throw new ForbiddenException('默认模板来源项目由平台维护');
    }
    if (project.userId !== userId) {
      throw new ForbiddenException('无权操作该项目');
    }
    if (expectedRevision !== undefined && Number(project.draftRevision) !== expectedRevision) {
      throw new ConflictException({
        code: 'PROJECT_REVISION_CONFLICT',
        message: '项目已被其他操作更新，请刷新后重试',
        currentRevision: project.draftRevision,
        expectedRevision,
      });
    }
    if (project.projectType === '2d') assertPageLocksAllowProjectType(project.config, dto.projectType);

    const changesDraft =
      dto.config !== undefined || (dto as any).draftUpdatedAt !== undefined;

    if (dto.name !== undefined) project.name = dto.name;
    if (dto.description !== undefined) project.description = dto.description;
    if (dto.config !== undefined) {
      project.config = project.projectType === '2d'
        ? preservePageLocks(project.id, project.config, dto.config)
        : dto.config;
    }
    if (dto.projectType !== undefined) project.projectType = dto.projectType;
    if ((dto as any).draftUpdatedAt !== undefined) {
      project.draftUpdatedAt = (dto as any).draftUpdatedAt;
    }
    if ((dto as any).publishTime !== undefined) {
      project.publishTime = (dto as any).publishTime;
    }
    if ((dto as any).currentPublishedReleaseId !== undefined) {
      project.currentPublishedReleaseId = (
        dto as any
      ).currentPublishedReleaseId;
    }
    if ((dto as any).latestReleaseId !== undefined) {
      project.latestReleaseId = (dto as any).latestReleaseId;
    }

    if (changesDraft) {
      project.draftRevision = this.nextDraftRevision(project.draftRevision);
    }

    return manager.getRepository(Project).save(project);
  }

  /**
   * 页面锁属于协作元数据，不应让页面内容草稿版本失效。
   */
  async updateConfigWithoutDraftMutation(
    id: string,
    userId: string,
    updateConfig: (project: Project) =>
      | { patches: ConfigPatch[]; renew?: boolean }
      | undefined,
    releaseOwnLock = false,
  ) {
    return this.projectRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Project);
      const project = await readEditorProject(repository, id, 'locks', true);
      const permission = project && await this.getCurrentUserPermission(project, userId, false, manager, true);
      if (!project || !permission) {
        throw new NotFoundException('项目不存在');
      }
      if (project.config?.templateSource || !releaseOwnLock && !['OWNER', 'EDIT'].includes(permission)) {
        throw new ForbiddenException('无权编辑该项目');
      }
      await loadStoredPages(repository, project);
      const update = updateConfig(project);
      if (!update) return project;
      const patch = configUpdate([...legacyPagePatches(project), ...update.patches]);
      await repository
        .createQueryBuilder()
        .update(Project)
        .set({
          config: patch.expression,
          ...(update.renew ? { updatedAt: () => '`updatedAt`' } : {}),
        })
        .where('id = :id', { id })
        .setParameters(patch.parameters)
        .execute();
      return project;
    });
  }

  /**
   * 仅在草稿版本仍与调用方一致时保存。
   * 该条件更新用于 Agent 和新版编辑器的写操作，防止并发编辑被静默覆盖。
   */
  async updateDraftWithExpectedRevision(
    id: string,
    userId: string,
    expectedRevision: number,
    draft: DraftUpdate,
    manager?: EntityManager,
  ) {
    // 整工程回执包含正文，读取前不能释放这次写入的行锁。
    const save = async (transaction: EntityManager) => {
      await this.commitDraftWithExpectedRevision(id, userId, expectedRevision, draft, transaction);
      return this.findOneAccessibleByUser(id, userId, transaction);
    };
    if (manager?.queryRunner?.isTransactionActive) return save(manager);
    return (manager ?? this.projectRepository.manager).transaction('READ COMMITTED', save);
  }

  async commitDraftWithExpectedRevision(
    id: string,
    userId: string,
    expectedRevision: number,
    draft: DraftUpdate,
    manager?: EntityManager,
  ) {
    const repository = manager?.getRepository(Project) ?? this.projectRepository;
    const patches = draft.configPatches;
    const authorizedProject = patches?.length
      ? await this.findAccessSummary(id, manager)
      : await repository.findOne({ where: { id } });
    const permission = authorizedProject && await this.getCurrentUserPermission(authorizedProject, userId, false, manager);
    if (!authorizedProject || !permission) throw new NotFoundException('项目不存在');
    if (authorizedProject.config?.templateSource || !['OWNER', 'EDIT'].includes(permission)) {
      throw new ForbiddenException('无权操作该项目');
    }
    const { committed, checkedLocks } = await commitProjectDraft(repository, authorizedProject, userId, expectedRevision, draft);
    if (committed) {
      // 条件更新精确递增一次，回执不能读到下一位写入者的版本。
      return { draftRevision: expectedRevision + 1 };
    }

    const current = await this.findAccessSummary(id, manager);
    if (!current) {
      throw new NotFoundException('项目不存在');
    }
    if (!(await this.canEditProject(current, userId, manager))) {
      throw new ForbiddenException('无权操作该项目');
    }

    if (Number(current.draftRevision) === expectedRevision && checkedLocks) {
      throw new ConflictException({
        code: 'PAGE_LOCK_CONFLICT',
        message: '页面编辑锁已变化，请重新加载并确认后再操作',
      });
    }

    throw new ConflictException({
      code: 'PROJECT_REVISION_CONFLICT',
      message: '项目已被其他操作更新，请刷新后重试',
      currentRevision: current.draftRevision,
      expectedRevision,
    });
  }

  async remove(id: string, userId: string) {
    await this.withLockedProject(
      id,
      (project, manager) => this.removeInTransaction(manager, project, userId),
      'READ COMMITTED',
    );
    return { message: '项目删除成功' };
  }

  async removeInTransaction(manager: EntityManager, project: Project, userId: string) {
    const { id } = project;
    if (project.config?.templateSource) {
      throw new ForbiddenException(
        '默认模板来源项目由平台维护，请在模板市场管理上下线',
      );
    }
    if (project.userId !== userId) throw new ForbiddenException('无权操作该项目');
    const grantRoots = await this.moduleRef
      .get(TemplateAssetUseService, { strict: false })
      .lockConsumerGrantRoots(manager, id, userId);
    if (Array.isArray(project.config?.shares) && project.config.shares.length) {
      // 资源发布服务依赖工程权限，删除时再解析归档服务，避免模块初始化循环。
      const { LegacyShareArchiveService } = await import('../project-shares/legacy/archive.service.js');
      await this.moduleRef.get(LegacyShareArchiveService, { strict: false }).archive(manager, project);
    }
    await removeProjectDraft(manager, id);
    for (const rootId of grantRoots) await collectUnreferencedProjectReleases(manager, rootId);
  }

  private sortByUpdatedAtDesc<T extends Pick<Project, 'updatedAt'>>(projects: T[]) {
    return [...projects].sort(
      (a, b) => this.toTime(b.updatedAt) - this.toTime(a.updatedAt),
    );
  }

  private toTime(value: Date | string | null | undefined) {
    if (!value) {
      return 0;
    }
    const time =
      value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isFinite(time) ? time : 0;
  }

  private nextDraftRevision(value: number | null | undefined) {
    const current = Number(value);
    return Number.isInteger(current) && current > 0 ? current + 1 : 1;
  }
}
