import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import {
  CreateCustomComponentDto,
  CreateReactMigrationDto,
  ImportCustomComponentsDto,
  UpdateCustomComponentDto,
} from './dto/custom-component.dto';
import { CustomComponent } from './entities/custom-component.entity';
import { CustomComponentVersion } from './entities/custom-component-version.entity';
import { PermissionsService } from '../permissions/permissions.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { CustomComponentCodePolicyService } from './custom-component-code-policy.service';

const DEFAULT_TEMPLATE = '<div class="glrich-custom-root"></div>';
const RELEASE_FORMAT = 'glrich-custom-component-release/v1';

@Injectable()
export class CustomComponentsService {
  constructor(
    @InjectRepository(CustomComponent)
    private readonly componentRepo: Repository<CustomComponent>,
    @InjectRepository(CustomComponentVersion)
    private readonly versionRepo: Repository<CustomComponentVersion>,
    private readonly usersService: UsersService,
    private readonly permissionsService: PermissionsService,
    private readonly codePolicy: CustomComponentCodePolicyService,
  ) {}

  async findAll(query: { status?: string; keyword?: string }) {
    const qb = this.componentRepo
      .createQueryBuilder('component')
      .orderBy('component.updatedAt', 'DESC');

    if (query.status) {
      qb.andWhere('component.status = :status', { status: query.status });
    }

    const keyword = String(query.keyword || '').trim();
    if (keyword) {
      qb.andWhere(
        '(component.name LIKE :keyword OR component.description LIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }

    return qb.getMany();
  }

  async findPublished(excludeArchived = false) {
    const query = this.componentRepo
      .createQueryBuilder('component')
      .where('(component.status = :published OR component.publishedAt IS NOT NULL)', { published: 'published' })
      .orderBy('component.updatedAt', 'DESC');
    if (excludeArchived) query.andWhere("component.status <> 'archived'");
    const components = await query.getMany();

    const result = await Promise.all(
      components.map(async (component) => {
        if (component.status === 'published') return component;

        const latestPublishedVersion = await this.versionRepo.findOne({
          where: { componentId: component.id },
          order: { version: 'DESC' },
        });
        if (!latestPublishedVersion) return null;

        const version = this.versionView(latestPublishedVersion);
        return {
          ...component,
          name: version.name ?? (excludeArchived ? '自定义组件 v' + version.version : component.name),
          description: version.name === undefined && !excludeArchived ? component.description : version.description ?? null,
          template: version.template,
          script: version.script,
          style: version.style,
          manifest: version.manifest,
          previewImage: version.previewImage,
          version: version.version,
          status: 'published',
          updatedAt: version.createdAt,
        } as CustomComponent;
      }),
    );

    return result.filter((item): item is CustomComponent => Boolean(item));
  }

  async findOne(id: string) {
    const component = await this.componentRepo.findOne({ where: { id } });
    if (!component) {
      throw new NotFoundException('Custom component not found');
    }
    return component;
  }

  async create(dto: CreateCustomComponentDto, user: any, manager = this.componentRepo.manager, agentGenerated = false) {
    const repo = manager.getRepository(CustomComponent);
    const values = this.draftValues(dto, this.getUserId(user));
    if (agentGenerated || dto.agentGenerated === true) this.codePolicy.assertSafe(values);
    return repo.save(repo.create(values));
  }

  private draftValues(dto: CreateCustomComponentDto, createdBy: string | null) {
    return {
      name: this.requireName(dto.name),
      description: this.normalizeOptionalText(dto.description),
      template: dto.template || DEFAULT_TEMPLATE,
      script: dto.script || '',
      style: dto.style || '',
      manifest: this.normalizeManifest(dto.manifest),
      previewImage: this.normalizeOptionalText(dto.previewImage),
      version: 0,
      status: 'draft' as const,
      createdBy,
      publishedAt: null,
    };
  }

  async update(id: string, dto: UpdateCustomComponentDto, user: any, transaction?: EntityManager) {
    const run = async (manager: EntityManager) => {
      const repo = manager.getRepository(CustomComponent);
      const component = await this.lockEditable(manager, id, user);
      this.assertExpectedState(component, dto.expectedStateHash);
      if (
        dto.expectedSourceHash &&
        this.hashSource(component) !== dto.expectedSourceHash
      ) {
        throw new ConflictException(
          'Custom component changed; refresh and regenerate the Agent draft',
        );
      }

      const nextSource = {
        template:
          dto.template !== undefined
            ? dto.template || DEFAULT_TEMPLATE
            : component.template,
        script: dto.script !== undefined ? dto.script || '' : component.script,
        style: dto.style !== undefined ? dto.style || '' : component.style,
        manifest:
          dto.manifest !== undefined
            ? this.normalizeManifest(dto.manifest)
            : this.normalizeManifest(component.manifest),
      };
      if (dto.agentGenerated) this.codePolicy.assertSafe(nextSource);

      if (dto.name !== undefined) component.name = this.requireName(dto.name);
      if (dto.description !== undefined) {
        component.description = this.normalizeOptionalText(dto.description);
      }
      component.template = nextSource.template;
      component.script = nextSource.script;
      component.style = nextSource.style;
      component.manifest = nextSource.manifest;
      if (dto.previewImage !== undefined) {
        component.previewImage = this.normalizeOptionalText(dto.previewImage);
      }
      if (component.status === 'published') component.status = 'draft';
      return repo.save(component);
    };
    return transaction ? run(transaction) : this.componentRepo.manager.transaction(run);
  }

  async createReactMigration(id: string, dto: CreateReactMigrationDto, user: any) {
    return this.componentRepo.manager.transaction(async (manager) => {
      const original = await this.lockEditable(manager, id, user);
      const repo = manager.getRepository(CustomComponent);
      const userId = this.getUserId(user);
      const source = {
        template: dto.template, script: dto.script, style: dto.style,
        manifest: this.normalizeManifest(dto.manifest),
      };
      const draftId = this.draftId(['custom-component:react-migration', userId, original.id, dto.requestId.toLowerCase()]);
      const previous = await repo.findOneBy({ id: draftId });
      if (previous) {
        if (previous.createdBy !== userId || this.hashSource(previous) !== this.hashSource(source)) {
          throw new ConflictException('该请求已有迁移草稿，请在组件库核对');
        }
        return previous;
      }
      if (this.hashSource(original) !== dto.expectedSourceHash) {
        throw new ConflictException('组件源码已变化，请重新生成迁移草稿');
      }
      this.codePolicy.assertSafe(source, { reactMigration: true });
      return repo.save(repo.create({
        id: draftId,
        name: `${Array.from(original.name).slice(0, 110).join('')} · React`,
        description: original.description,
        ...source,
        previewImage: null,
        version: 0,
        status: 'draft',
        createdBy: userId,
        publishedAt: null,
      }));
    });
  }

  async findOneEditableForAgent(
    id: string,
    userId: string,
    expectedSourceHash: string,
  ) {
    const [component, user, permissionCodes] = await Promise.all([
      this.findOne(id),
      this.usersService.findById(userId),
      this.permissionsService.getUserPermissionCodes(userId),
    ]);
    if (!user) throw new ForbiddenException('User not found');
    if (
      !this.isAdmin(user) &&
      !permissionCodes.includes('customComponent:manage')
    ) {
      throw new ForbiddenException('No permission to manage custom components');
    }
    this.assertCanEdit(component, user);
    if (this.hashSource(component) !== expectedSourceHash) {
      throw new ConflictException(
        'Custom component changed; refresh before generating an Agent draft',
      );
    }
    return component;
  }

  hashSource(value: {
    template?: string;
    script?: string;
    style?: string;
    manifest?: Record<string, unknown> | null;
  }) {
    return createHash('sha256')
      .update(
        this.stableJson({
          template: String(value.template || ''),
          script: String(value.script || ''),
          style: String(value.style || ''),
          manifest: this.normalizeManifest(value.manifest),
        }),
      )
      .digest('hex');
  }

  hashState(component: CustomComponent) {
    return createHash('sha256')
      .update(
        this.stableJson({
          name: component.name,
          description: component.description ?? null,
          previewImage: component.previewImage ?? null,
          version: Number(component.version || 0),
          status: component.status,
          template: String(component.template || ''),
          script: String(component.script || ''),
          style: String(component.style || ''),
          manifest: this.normalizeManifest(component.manifest),
        }),
      )
      .digest('hex');
  }

  async remove(id: string, user: any) {
    const component = await this.findOne(id);
    this.assertCanEdit(component, user);
    await this.componentRepo.remove(component);
  }

  async publish(id: string, user: any, expectedStateHash?: string, transaction?: EntityManager) {
    const run = async (manager: EntityManager) => {
      const component = await this.lockEditable(manager, id, user);
      this.assertExpectedState(component, expectedStateHash);
      component.manifest = this.normalizeManifest(component.manifest);
      component.version = Number(component.version || 0) + 1;
      component.status = 'published';
      component.publishedAt = new Date();

      const saved = await manager.getRepository(CustomComponent).save(component);
      const versions = manager.getRepository(CustomComponentVersion);
      await versions.save(
        versions.create({
          componentId: saved.id,
          version: saved.version,
          template: saved.template,
          script: saved.script,
          style: saved.style,
          manifest: { schemaVersion: RELEASE_FORMAT, manifest: saved.manifest, name: saved.name, description: saved.description },
          previewImage: saved.previewImage,
          summary: `Published v${saved.version}`,
          createdBy: this.getUserId(user),
        }),
      );
      return saved;
    };
    return transaction ? run(transaction) : this.componentRepo.manager.transaction(run);
  }

  async versions(id: string) {
    await this.findOne(id);
    const versions = await this.versionRepo.find({
      where: { componentId: id },
      order: { version: 'DESC' },
    });
    return versions.map(version => this.versionView(version));
  }

  async rollback(id: string, version: number, user: any, expectedStateHash?: string) {
    return this.componentRepo.manager.transaction(async (manager) => {
      const component = await this.lockEditable(manager, id, user);
      this.assertExpectedState(component, expectedStateHash);
      const target = await manager.getRepository(CustomComponentVersion).findOne({
        where: { componentId: id, version },
      });
      if (!target) throw new NotFoundException('Custom component version not found');

      const snapshot = this.versionView(target);
      component.template = snapshot.template;
      component.script = snapshot.script;
      component.style = snapshot.style;
      component.manifest = snapshot.manifest;
      component.previewImage = snapshot.previewImage;
      component.status = 'draft';
      return manager.getRepository(CustomComponent).save(component);
    });
  }

  async importLocal(dto: ImportCustomComponentsDto, user: any) {
    const list = Array.isArray(dto.components) ? dto.components : [];
    const userId = this.getUserId(user);
    const drafts = list.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new BadRequestException('导入内容必须为组件对象');
      return this.draftValues(item, userId);
    });
    if (!drafts.length) return [];
    const requestId = dto.requestId?.toLowerCase();
    return this.componentRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(CustomComponent);
      if (!requestId) return repo.save(repo.create(drafts));
      if (!userId || !await manager.findOne(User, { select: { id: true }, where: { id: userId }, lock: { mode: 'pessimistic_write' } }))
        throw new ForbiddenException('当前账号不可用');
      const fingerprint = createHash('sha256').update(this.stableJson(drafts)).digest('hex');
      const ids = drafts.map((_, index) => this.draftId(['custom-component:import', userId, requestId, fingerprint, index]));
      const previous = await repo.findBy({ id: In(ids) });
      if (!previous.length) return repo.save(repo.create(drafts.map((draft, index) => ({ ...draft, id: ids[index] }))));
      if (previous.length !== ids.length || previous.some(component => component.createdBy !== userId))
        throw new ConflictException('该导入请求已有记录，请到组件库核对');
      const byId = new Map(previous.map(component => [component.id, component]));
      return ids.map(id => byId.get(id)!);
    });
  }

  private draftId(key: readonly unknown[]) {
    const hex = createHash('sha256').update(JSON.stringify(key)).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }

  versionView(version: CustomComponentVersion) {
    const stored = version.manifest;
    if (stored?.schemaVersion === RELEASE_FORMAT && typeof stored.name === 'string' && stored.manifest &&
        typeof stored.manifest === 'object' && !Array.isArray(stored.manifest)) {
      return { ...version, manifest: this.normalizeManifest(stored.manifest), name: stored.name as string,
        description: typeof stored.description === 'string' ? stored.description : null };
    }
    return { ...version, manifest: this.normalizeManifest(stored), name: undefined, description: undefined };
  }

  private requireName(name: string) {
    const value = String(name || '').trim();
    if (!value) {
      throw new BadRequestException('Component name is required');
    }
    if (value.length > 120) {
      throw new BadRequestException('Component name is too long');
    }
    return value;
  }

  private async lockEditable(manager: EntityManager, id: string, user: any) {
    const component = await manager
      .getRepository(CustomComponent)
      .createQueryBuilder('component')
      .setLock('pessimistic_write')
      .where('component.id = :id', { id })
      .getOne();
    if (!component) throw new NotFoundException('Custom component not found');
    this.assertCanEdit(component, user);
    return component;
  }

  private assertExpectedState(component: CustomComponent, expected?: string) {
    if (expected && this.hashState(component) !== expected) {
      throw new ConflictException('组件已被修改，请刷新后重新确认');
    }
  }

  private normalizeOptionalText(value?: string | null) {
    const text = String(value || '').trim();
    return text ? text : null;
  }

  private normalizeManifest(value: any) {
    const manifest = value && typeof value === 'object' && !Array.isArray(value)
      ? { ...value }
      : {};

    return {
      dataSchema: Array.isArray(manifest.dataSchema) ? manifest.dataSchema : [],
      visualChannels: Array.isArray(manifest.visualChannels)
        ? manifest.visualChannels
        : [],
      events: Array.isArray(manifest.events) ? manifest.events : [],
      exposedProperties: Array.isArray(manifest.exposedProperties)
        ? manifest.exposedProperties
        : [],
      ...manifest,
    };
  }

  private stableJson(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableJson(item)).join(',')}]`;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>).sort(
        ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
      );
      return `{${entries
        .map(
          ([key, child]) =>
            `${JSON.stringify(key)}:${this.stableJson(child)}`,
        )
        .join(',')}}`;
    }
    return JSON.stringify(value) ?? 'undefined';
  }

  private assertCanEdit(component: CustomComponent, user: any) {
    if (this.isAdmin(user)) return;
    const userId = this.getUserId(user);
    if (component.createdBy && component.createdBy === userId) return;
    throw new ForbiddenException('No permission to manage this component');
  }

  private isAdmin(user: any) {
    return (
      user?.isSuperAdmin === true ||
      Number(user?.isSuperAdmin || 0) === 1 ||
      String(user?.username || '').toLowerCase() === 'admin'
    );
  }

  private getUserId(user: any) {
    return String(user?.id || user?.userId || '').trim() || null;
  }
}
