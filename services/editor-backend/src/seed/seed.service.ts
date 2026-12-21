import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DbSource } from '../data-access/entities/db-source.entity';
import { FileSource } from '../data-access/entities/file-source.entity';
import { Permission } from '../permissions/entities/permission.entity';
import { ProjectPage } from '../project-pages/entities/project-page.entity';
import { Project } from '../projects/entities/project.entity';
import { RolePermission } from '../role-permissions/entities/role-permission.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { User } from '../users/entities/user.entity';
import { setLocalDevAuthUserContext } from '../auth/local-dev-auth';

type PermissionSeed = Pick<
  Permission,
  | 'id'
  | 'permissionName'
  | 'permissionCode'
  | 'resourceType'
  | 'parentId'
  | 'path'
  | 'routeName'
  | 'icon'
  | 'sortOrder'
  | 'status'
>;

type RoleSeed = Pick<
  Role,
  'id' | 'roleName' | 'roleCode' | 'description' | 'status' | 'isSystem'
>;

const SYSTEM_PERMISSIONS: PermissionSeed[] = [
  {
    id: 'perm-public-resource-write',
    permissionName: '公共资源库管理',
    permissionCode: 'resource:public:write',
    resourceType: 'button',
    parentId: '0',
    path: null,
    routeName: null,
    icon: null,
    sortOrder: 21,
    status: 1,
  },
  {
    id: 'perm-public-model-write',
    permissionName: '公共模型库管理',
    permissionCode: 'resource:model:public:write',
    resourceType: 'button',
    parentId: '0',
    path: null,
    routeName: null,
    icon: null,
    sortOrder: 20,
    status: 1,
  },
  {
    id: 'perm-project-manage',
    permissionName: 'Project Management',
    permissionCode: 'project:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project',
    routeName: null,
    icon: null,
    sortOrder: 1,
    status: 1,
  },
  {
    id: 'perm-project-list',
    permissionName: 'Project List',
    permissionCode: 'project:list',
    resourceType: 'menu',
    parentId: 'perm-project-manage',
    path: '/project/items',
    routeName: 'HomeItems',
    icon: null,
    sortOrder: 1,
    status: 1,
  },
  {
    id: 'perm-data-manage',
    permissionName: 'Data Management',
    permissionCode: 'datamanagement:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/data',
    routeName: null,
    icon: null,
    sortOrder: 2,
    status: 1,
  },
  {
    id: 'perm-data-model',
    permissionName: 'Data Model',
    permissionCode: 'datamanagement:model',
    resourceType: 'menu',
    parentId: 'perm-data-manage',
    path: '/project/data-management',
    routeName: 'DataManagement',
    icon: null,
    sortOrder: 1,
    status: 1,
  },
  {
    id: 'perm-data-font',
    permissionName: 'Font Management',
    permissionCode: 'datamanagement:font',
    resourceType: 'menu',
    parentId: 'perm-data-manage',
    path: '/project/font-management',
    routeName: 'FontManagement',
    icon: null,
    sortOrder: 2,
    status: 1,
  },
  {
    id: 'perm-data-http-secret',
    permissionName: 'HTTP Secret Templates',
    permissionCode: 'dataaccess:http-secret',
    resourceType: 'button',
    parentId: 'perm-data-manage',
    path: null,
    routeName: null,
    icon: null,
    sortOrder: 3,
    status: 1,
  },
  {
    id: 'perm-publish-manage',
    permissionName: 'Publish Management',
    permissionCode: 'publish:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/shares',
    routeName: 'ProjectShares',
    icon: null,
    sortOrder: 3,
    status: 1,
  },
  {
    id: 'perm-platform-manage',
    permissionName: 'Platform Management',
    permissionCode: 'platform:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/organization',
    routeName: 'OrganizationManagement',
    icon: null,
    sortOrder: 4,
    status: 1,
  },
  {
    id: 'perm-organization-user',
    permissionName: 'User Management',
    permissionCode: 'organization:user',
    resourceType: 'menu',
    parentId: 'perm-platform-manage',
    path: '/project/organization',
    routeName: null,
    icon: null,
    sortOrder: 1,
    status: 1,
  },
  {
    id: 'perm-organization-role',
    permissionName: 'Role Management',
    permissionCode: 'organization:role',
    resourceType: 'menu',
    parentId: 'perm-platform-manage',
    path: '/project/organization',
    routeName: null,
    icon: null,
    sortOrder: 2,
    status: 1,
  },
  {
    id: 'perm-custom-component-manage',
    permissionName: 'Custom Component',
    permissionCode: 'customComponent:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/custom-components',
    routeName: 'CustomComponent',
    icon: null,
    sortOrder: 5,
    status: 1,
  },
  {
    id: 'perm-component-combination-manage',
    permissionName: 'Component Combination',
    permissionCode: 'componentCombination:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/component-combination',
    routeName: 'Project-ComponentCombination',
    icon: null,
    sortOrder: 6,
    status: 1,
  },
  {
    id: 'perm-bug-manage',
    permissionName: 'Bug Management',
    permissionCode: 'bug:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/bug-management',
    routeName: 'Project-BugManagement',
    icon: null,
    sortOrder: 7,
    status: 1,
  },
  {
    id: 'perm-operation-log-manage',
    permissionName: 'Operation Log Management',
    permissionCode: 'operationLog:manage',
    resourceType: 'menu',
    parentId: '0',
    path: '/project/operation-log',
    routeName: 'Project-OperationLog',
    icon: null,
    sortOrder: 8,
    status: 1,
  },
];

const SYSTEM_ROLES: RoleSeed[] = [
  {
    id: 'role-super-admin',
    roleName: 'Super Admin',
    roleCode: 'SUPER_ADMIN',
    description: 'System super administrator',
    status: 1,
    isSystem: 1,
  },
  {
    id: 'role-editor',
    roleName: 'Editor',
    roleCode: 'EDITOR',
    description: 'Project editor',
    status: 1,
    isSystem: 1,
  },
  {
    id: 'role-viewer',
    roleName: 'Viewer',
    roleCode: 'VIEWER',
    description: 'Read only viewer',
    status: 1,
    isSystem: 1,
  },
];

const DEFAULT_PROJECT_SEED_KEY = 'system-default-project';
const DEFAULT_PROJECT_PAGE_UID = 'home';

@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(ProjectPage)
    private readonly projectPageRepository: Repository<ProjectPage>,
    @InjectRepository(DbSource)
    private readonly dbSourceRepository: Repository<DbSource>,
    @InjectRepository(DataAccess)
    private readonly dataAccessRepository: Repository<DataAccess>,
    @InjectRepository(FileSource)
    private readonly fileSourceRepository: Repository<FileSource>,
  ) {}

  async onModuleInit() {
    if (process.env.SEED_AUTO_RUN === 'false') {
      return;
    }

    await this.runSeeds();
  }

  async runSeeds() {
    await this.ensureDefaultAdmin();
    await this.seedRbac();
    await this.assignLegacyDataAccessOwners();
    await this.ensureDefaultProject();
  }

  private get adminUsername() {
    return process.env.DEFAULT_ADMIN_USERNAME?.trim() || 'admin';
  }

  private async ensureDefaultAdmin() {
    const username = this.adminUsername;
    const email =
      process.env.DEFAULT_ADMIN_EMAIL?.trim() || `${username}@w3d.local`;

    const existing = await this.usersRepository.findOneBy({ username });
    if (existing) {
      if (!existing.isSuperAdmin) {
        throw new Error('DEFAULT_ADMIN_USERNAME 已由非管理员账号使用');
      }
      setLocalDevAuthUserContext(existing);
      this.logger.log('Default admin account is ready');
      return;
    }

    const password = process.env.DEFAULT_ADMIN_PASSWORD;
    if (!password?.trim()) {
      throw new Error('首次启动需要设置 DEFAULT_ADMIN_PASSWORD');
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = this.usersRepository.create({
      username,
      nickname: username,
      email,
      password: hashedPassword,
      status: 1,
      isSuperAdmin: 1,
      accessTimeLimitIds: [],
    });

    await this.usersRepository.save(user);
    setLocalDevAuthUserContext(user);
    this.logger.log(`Created default admin account: ${username}`);
  }

  private async seedRbac() {
    for (const permission of SYSTEM_PERMISSIONS) {
      await this.upsertPermission(permission);
    }

    for (const role of SYSTEM_ROLES) {
      await this.upsertRole(role);
    }

    await this.bindRolePermissions(
      'role-super-admin',
      SYSTEM_PERMISSIONS.map((item) => item.id),
    );
    await this.bindRolePermissions('role-editor', [
      'perm-project-manage',
      'perm-project-list',
      'perm-data-manage',
      'perm-data-model',
      'perm-data-font',
      'perm-publish-manage',
      'perm-custom-component-manage',
      'perm-component-combination-manage',
    ]);
    await this.bindRolePermissions('role-viewer', ['perm-project-list']);

    const admin = await this.usersRepository.findOne({
      where: { username: this.adminUsername },
    });

    if (admin) {
      await this.bindUserRole(admin.id, 'role-super-admin');
    }

    this.logger.log('RBAC seed completed');
  }

  private async assignLegacyDataAccessOwners() {
    const admin = await this.usersRepository.findOne({
      where: { username: this.adminUsername },
    });
    if (!admin) {
      this.logger.warn('Skip legacy data access owner assignment because admin user is missing');
      return;
    }

    const [dbSources, dataAccesses, fileSources] = await Promise.all([
      this.dbSourceRepository.update({ ownerId: IsNull() }, { ownerId: admin.id }),
      this.dataAccessRepository.update({ ownerId: IsNull() }, { ownerId: admin.id }),
      this.fileSourceRepository.update({ ownerId: IsNull() }, { ownerId: admin.id }),
    ]);

    const affected =
      (dbSources.affected || 0) +
      (dataAccesses.affected || 0) +
      (fileSources.affected || 0);
    if (affected > 0) {
      this.logger.log(`Assigned ${affected} legacy data access records to admin`);
    }
  }

  async ensureDefaultProject() {
    const admin = await this.usersRepository.findOne({
      where: { username: this.adminUsername },
    });

    if (!admin) {
      this.logger.warn('Skip default project seed because admin user is missing');
      return;
    }

    const existingProject = await this.projectRepository.findOne({
      where: { userId: admin.id },
    });

    if (
      existingProject &&
      this.getProjectSeedKey(existingProject) === DEFAULT_PROJECT_SEED_KEY
    ) {
      if (!Object.hasOwn(existingProject.config ?? {}, 'pages')) {
        await this.ensureDefaultProjectHomePage(existingProject.id);
      }
      this.logger.log('Default seed project is ready');
      return;
    }

    const seededProject = await this.projectRepository.findOne({
      where: {},
    });
    if (seededProject) {
      this.logger.log('Skip default project seed because projects already exist');
      return;
    }

    const defaultProject = this.getDefaultProjectConfig();
    const defaultPage = this.getDefaultPageConfig();
    const projectId = randomUUID();
    const pageId = randomUUID();

    const project = this.projectRepository.create({
      id: projectId,
      name: defaultProject.name,
      description: defaultProject.description,
      projectType: defaultProject.projectType,
      userId: admin.id,
      draftUpdatedAt: new Date(),
      config: {
        seedKey: DEFAULT_PROJECT_SEED_KEY,
        pages: [{
          ...defaultPage, id: pageId, pageUid: randomUUID(), pageRole: 'display',
          sortOrder: 0, isHome: 1, lockStatus: 0, status: 0, contentJson: this.getDefaultProjectContent(),
          createTime: new Date().toISOString(), updateTime: new Date().toISOString(),
        }],
        pageFolders: [],
        schemaVersion: 1,
      },
    });

    await this.projectRepository.save(project);
    this.logger.log(`Created default seed project: ${project.name}`);
  }

  private async upsertPermission(item: PermissionSeed) {
    const existing = await this.permissionRepository.findOne({
      where: { permissionCode: item.permissionCode },
    });

    if (existing) {
      existing.permissionName = item.permissionName;
      existing.resourceType = item.resourceType;
      existing.parentId = item.parentId;
      existing.path = item.path;
      existing.routeName = item.routeName;
      existing.icon = item.icon;
      existing.sortOrder = item.sortOrder;
      existing.status = item.status;
      await this.permissionRepository.save(existing);
      return existing;
    }

    return this.permissionRepository.save(
      this.permissionRepository.create({
        ...item,
      }),
    );
  }

  private async upsertRole(item: RoleSeed) {
    const existing = await this.roleRepository.findOne({
      where: { roleCode: item.roleCode },
    });

    if (existing) {
      existing.roleName = item.roleName;
      existing.description = item.description;
      existing.status = item.status;
      existing.isSystem = item.isSystem;
      await this.roleRepository.save(existing);
      return existing;
    }

    return this.roleRepository.save(
      this.roleRepository.create({
        ...item,
      }),
    );
  }

  private async bindRolePermissions(roleId: string, permissionIds: string[]) {
    await this.rolePermissionRepository.delete({ roleId });

    if (!permissionIds.length) {
      return;
    }

    await this.rolePermissionRepository.save(
      permissionIds.map((permissionId) =>
        this.rolePermissionRepository.create({
          id: randomUUID(),
          roleId,
          permissionId,
        }),
      ),
    );
  }

  private async bindUserRole(userId: string, roleId: string) {
    const existing = await this.userRoleRepository.findOne({
      where: { userId, roleId },
    });
    if (existing) {
      return existing;
    }

    return this.userRoleRepository.save(
      this.userRoleRepository.create({
        id: randomUUID(),
        userId,
        roleId,
      }),
    );
  }

  private async ensureDefaultProjectHomePage(projectId: string) {
    const existingHomePage = await this.projectPageRepository.findOne({
      where: { projectId, isHome: 1 },
    });

    if (existingHomePage) {
      return;
    }

    const firstPage = await this.projectPageRepository.findOne({
      where: { projectId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    if (firstPage) {
      firstPage.isHome = 1;
      if (!firstPage.contentJson) {
        firstPage.contentJson = this.getDefaultProjectContent();
      }
      await this.projectPageRepository.save(firstPage);
      return;
    }

    const defaultPage = this.getDefaultPageConfig();
    await this.projectPageRepository.save(
      this.projectPageRepository.create({
        id: randomUUID(),
        projectId,
        pageUid: DEFAULT_PROJECT_PAGE_UID,
        pageName: defaultPage.pageName,
        pageCode: defaultPage.pageCode,
        description: defaultPage.description,
        width: defaultPage.width,
        height: defaultPage.height,
        backgroundColor: defaultPage.backgroundColor,
        backgroundImage: null,
        folderId: null,
        sortOrder: 0,
        isHome: 1,
        lockStatus: 0,
        lockUserId: null,
        lockUsername: null,
        lockTime: null,
        contentJson: this.getDefaultProjectContent(),
      }),
    );
  }

  private getProjectSeedKey(project: Project) {
    return (project.config as any)?.seedKey || null;
  }

  private getDefaultProjectConfig() {
    return {
      name: process.env.INIT_PROJECT_NAME || 'Default Project',
      description:
        process.env.INIT_PROJECT_DESCRIPTION ||
        'System initialized default project',
      projectType: process.env.INIT_PROJECT_TYPE || '2d',
    };
  }

  private getDefaultPageConfig() {
    return {
      pageName: process.env.INIT_PROJECT_PAGE_NAME || 'Home',
      pageCode: process.env.INIT_PROJECT_PAGE_CODE || 'home',
      description:
        process.env.INIT_PROJECT_PAGE_DESCRIPTION ||
        'System initialized default home page',
      width: this.parseIntegerEnv('INIT_PROJECT_PAGE_WIDTH', 1920),
      height: this.parseIntegerEnv('INIT_PROJECT_PAGE_HEIGHT', 1080),
      backgroundColor:
        process.env.INIT_PROJECT_PAGE_BACKGROUND || '#0f172a',
    };
  }

  private getDefaultProjectContent() {
    const page = this.getDefaultPageConfig();
    return JSON.stringify({
      editCanvasConfig: {
        width: page.width,
        height: page.height,
        background: page.backgroundColor,
        selectColor: true,
        pageParams: [],
      },
      componentList: [],
      requestGlobalConfig: {
        requestDataPond: [],
      },
      version: '1.0',
    });
  }

  private parseIntegerEnv(name: string, fallback: number) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }
}
