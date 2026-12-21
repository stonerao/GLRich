import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, type EntityManager } from 'typeorm';
import {
  CreateComponentCombinationDto,
  ImportComponentCombinationsDto,
  UpdateComponentCombinationDto,
} from './dto/component-combination.dto';
import { ComponentCombination } from './entities/component-combination.entity';
import { ComponentCombinationVersion } from './entities/component-combination-version.entity';
import { withoutDraftBiSource } from '../project-releases/draft-bi-source';

const DEFAULT_DEFINITION = {
  editorType: 'chart',
  insertMode: 'group',
  bounds: { x: 0, y: 0, w: 0, h: 0 },
  components: [],
};
const releaseFormat = 'glrich-component-combination-release/v1';

@Injectable()
export class ComponentCombinationsService {
  constructor(
    @InjectRepository(ComponentCombination)
    private readonly combinationRepo: Repository<ComponentCombination>,
    @InjectRepository(ComponentCombinationVersion)
    private readonly versionRepo: Repository<ComponentCombinationVersion>,
  ) {}

  async findAll(query: { status?: string; keyword?: string }) {
    const qb = this.combinationRepo
      .createQueryBuilder('combination')
      .orderBy('combination.updatedAt', 'DESC');

    if (query.status) {
      qb.andWhere('combination.status = :status', { status: query.status });
    }

    const keyword = String(query.keyword || '').trim();
    if (keyword) {
      qb.andWhere(
        '(combination.name LIKE :keyword OR combination.description LIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }

    return (await qb.getMany()).map((combination) => this.safeCombination(combination));
  }

  async findPublished(excludeArchived = false) {
    const query = this.combinationRepo
      .createQueryBuilder('combination')
      .where('(combination.status = :published OR combination.publishedAt IS NOT NULL)', { published: 'published' })
      .orderBy('combination.updatedAt', 'DESC');
    if (excludeArchived) query.andWhere("combination.status <> 'archived'");
    const combinations = await query.getMany();

    const result = await Promise.all(
      combinations.map(async (combination) => {
        if (combination.status === 'published') return this.safeCombination(combination);

        const latestPublishedVersion = await this.versionRepo.findOne({
          where: { combinationId: combination.id },
          order: { version: 'DESC' },
        });
        if (!latestPublishedVersion) return null;

        const snapshot = this.versionView(latestPublishedVersion);
        return {
          ...combination,
          name: snapshot.name ?? (excludeArchived ? '组件组合 v' + snapshot.version : combination.name),
          description: snapshot.name === undefined && !excludeArchived ? combination.description : snapshot.description ?? null,
          definition: snapshot.definition,
          previewImage: snapshot.previewImage,
          version: snapshot.version,
          status: 'published',
          updatedAt: snapshot.createdAt,
        } as ComponentCombination;
      }),
    );

    return result.filter((item): item is ComponentCombination => Boolean(item));
  }

  async findOne(id: string) {
    const combination = await this.combinationRepo.findOne({ where: { id } });
    if (!combination) {
      throw new NotFoundException('Component combination not found');
    }
    return this.safeCombination(combination);
  }

  async create(dto: CreateComponentCombinationDto, user: any, manager = this.combinationRepo.manager) {
    const repo = manager.getRepository(ComponentCombination);
    const combination = repo.create({
      name: this.requireName(dto.name),
      description: this.normalizeOptionalText(dto.description),
      definition: this.normalizeDefinition(dto.definition),
      previewImage: this.normalizeOptionalText(dto.previewImage),
      version: 0,
      status: 'draft',
      createdBy: this.getUserId(user),
      publishedAt: null,
    });

    return this.safeCombination(await repo.save(combination));
  }

  async update(id: string, dto: UpdateComponentCombinationDto, user: any, transaction?: EntityManager) {
    return this.withLockedCombination(id, user, async (combination, repo) => {
      this.assertRevision(combination, dto.expectedRevisionToken);
      if (
        dto.expectedDefinitionHash &&
        this.hashDefinition(combination.definition) !== dto.expectedDefinitionHash
      ) {
        throw new ConflictException(
          'Component combination changed; refresh and regenerate the Agent draft',
        );
      }

      if (dto.name !== undefined) combination.name = this.requireName(dto.name);
      if (dto.description !== undefined) {
        combination.description = this.normalizeOptionalText(dto.description);
      }
      if (dto.definition !== undefined) {
        combination.definition = this.normalizeDefinition(dto.definition);
      }
      if (dto.previewImage !== undefined) {
        combination.previewImage = this.normalizeOptionalText(dto.previewImage);
      }
      if (combination.status === 'published') combination.status = 'draft';
      return this.safeCombination(await repo.save(combination));
    }, transaction);
  }

  async remove(id: string, user: any) {
    const combination = await this.findOne(id);
    this.assertCanEdit(combination, user);
    await this.combinationRepo.remove(combination);
  }

  async publish(id: string, user: any, expectedRevisionToken?: string, transaction?: EntityManager) {
    return this.withLockedCombination(id, user, async (combination, repo, manager) => {
      this.assertRevision(combination, expectedRevisionToken);
      combination.definition = this.normalizeDefinition(combination.definition);
      this.assertPublishable(combination.definition);
      combination.version = Number(combination.version || 0) + 1;
      combination.status = 'published';
      combination.publishedAt = new Date();

      const saved = await repo.save(combination);
      const versions = manager.getRepository(ComponentCombinationVersion);
      await versions.save(versions.create({
        combinationId: saved.id,
        version: saved.version,
        definition: {
          schemaVersion: releaseFormat,
          definition: saved.definition,
          name: saved.name,
          description: saved.description,
        },
        previewImage: saved.previewImage,
        summary: `Published v${saved.version}`,
        createdBy: this.getUserId(user),
      }));
      return this.safeCombination(saved);
    }, transaction);
  }

  async versions(id: string) {
    await this.findOne(id);
    const versions = await this.versionRepo.find({
      where: { combinationId: id },
      order: { version: 'DESC' },
    });
    return versions.map(version => this.versionView(version));
  }

  async rollback(id: string, version: number, user: any, expectedRevisionToken?: string) {
    return this.withLockedCombination(id, user, async (combination, repo, manager) => {
      this.assertRevision(combination, expectedRevisionToken);
      const target = await manager.getRepository(ComponentCombinationVersion).findOne({ where: { combinationId: id, version } });
      if (!target) throw new NotFoundException('Component combination version not found');
      const snapshot = this.versionView(target);
      combination.definition = snapshot.definition;
      combination.previewImage = snapshot.previewImage;
      combination.status = 'draft';
      return this.safeCombination(await repo.save(combination));
    });
  }

  async importLocal(dto: ImportComponentCombinationsDto, user: any) {
    const list = Array.isArray(dto.combinations) ? dto.combinations : [];
    const result: ComponentCombination[] = [];
    for (const item of list) {
      result.push(await this.create(item, user));
    }
    return result;
  }

  private requireName(name: string) {
    const value = String(name || '').trim();
    if (!value) {
      throw new BadRequestException('Component combination name is required');
    }
    if (value.length > 120) {
      throw new BadRequestException('Component combination name is too long');
    }
    return value;
  }

  private normalizeOptionalText(value?: string | null) {
    const text = String(value || '').trim();
    return text ? text : null;
  }

  private normalizeDefinition(value: any) {
    const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const serialized = JSON.stringify(input);
    const sanitized = withoutDraftBiSource(serialized);
    const definition = sanitized === serialized ? { ...input } : JSON.parse(sanitized);
    const rawBounds = definition.bounds && typeof definition.bounds === 'object'
      ? definition.bounds
      : {};

    return {
      ...DEFAULT_DEFINITION,
      ...definition,
      editorType: 'chart',
      insertMode: definition.insertMode || 'group',
      bounds: {
        x: this.toFiniteNumber(rawBounds.x, 0),
        y: this.toFiniteNumber(rawBounds.y, 0),
        w: this.toFiniteNumber(rawBounds.w, 0),
        h: this.toFiniteNumber(rawBounds.h, 0),
      },
      components: Array.isArray(definition.components) ? definition.components : [],
    };
  }

  private safeCombination(combination: ComponentCombination): ComponentCombination & { revisionToken: string } {
    const definition = this.normalizeDefinition(combination.definition);
    return Object.assign(Object.create(Object.getPrototypeOf(combination)), combination, {
      definition,
      revisionToken: this.revisionToken(combination, definition),
    });
  }

  versionView(version: ComponentCombinationVersion) {
    const stored = version.definition;
    if (stored?.schemaVersion === releaseFormat && typeof stored.name === 'string' && stored.definition &&
        typeof stored.definition === 'object' && !Array.isArray(stored.definition)) {
      return { ...version, definition: this.normalizeDefinition(stored.definition), name: stored.name as string,
        description: typeof stored.description === 'string' ? stored.description : null };
    }
    return { ...version, definition: this.normalizeDefinition(stored), name: undefined, description: undefined };
  }

  private async withLockedCombination<T>(id: string, user: any,
    work: (combination: ComponentCombination, repo: Repository<ComponentCombination>, manager: EntityManager) => Promise<T>,
    transaction?: EntityManager,
  ) {
    const run = async (manager: EntityManager) => {
      const repo = manager.getRepository(ComponentCombination);
      const combination = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!combination) throw new NotFoundException('Component combination not found');
      this.assertCanEdit(combination, user);
      return work(combination, repo, manager);
    };
    return transaction ? run(transaction) : this.combinationRepo.manager.transaction(run);
  }

  revisionToken(combination: ComponentCombination, definition = this.normalizeDefinition(combination.definition)) {
    return createHash('sha256').update(this.stableJson([combination.id, combination.version, combination.status,
      combination.name, combination.description, combination.previewImage, definition])).digest('hex');
  }

  private assertRevision(combination: ComponentCombination, token?: string) {
    if (token && token !== this.revisionToken(combination))
      throw new ConflictException('组件组合已更新，重新打开后再操作');
  }

  private assertPublishable(definition: Record<string, any> | null) {
    if (!definition || !Array.isArray(definition.components) || !definition.components.length) {
      throw new BadRequestException('Component combination has no components');
    }
  }

  private toFiniteNumber(value: any, fallback: number) {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
  }

  private hashDefinition(value: unknown) {
    return createHash('sha256')
      .update(this.stableJson(this.normalizeDefinition(value)))
      .digest('hex');
  }

  private stableJson(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.stableJson(item)).join(',')}]`;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>).sort(
        ([left], [right]) => left.localeCompare(right),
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

  private assertCanEdit(combination: ComponentCombination, user: any) {
    if (this.isAdmin(user)) return;
    const userId = this.getUserId(user);
    if (combination.createdBy && combination.createdBy === userId) return;
    throw new ForbiddenException('No permission to manage this component combination');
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
