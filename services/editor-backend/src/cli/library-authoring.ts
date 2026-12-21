import { Injectable } from '@nestjs/common';
import type { cliLibraryCreateSchema, cliLibraryPublishPlanSchema, cliLibraryUpdateSchema } from '@w3d/contracts/schemas';
import { DataSource, Not, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ComponentCombinationsService } from '../component-combinations/component-combinations.service';
import { ComponentCombination } from '../component-combinations/entities/component-combination.entity';
import { CustomComponentsService } from '../custom-components/custom-components.service';
import { CustomComponentCodePolicyService } from '../custom-components/custom-component-code-policy.service';
import { CustomComponent } from '../custom-components/entities/custom-component.entity';
import { PermissionsService } from '../permissions/permissions.service';
import type { User } from '../users/entities/user.entity';
import type { CliCredential, CliLibraryKind, CliLibraryPublishEffect, CliLibraryWriteReceipt } from './entities';
import { CliImports } from './imports';
import { validateTree } from './library';
import { CliLibraryAuthority, libraryScope } from './library-authority';
import { CliOperations } from './operations';
import { paginate, type Pagination } from './pagination';
import { requireCliScope } from './project-access';
import { cliError } from './protocol';

type Component = ComponentCombination | CustomComponent;
type PublishEffect = CliLibraryPublishEffect & { baselineHash: string; ownerId: string | null };
type CreateInput = z.infer<typeof cliLibraryCreateSchema>;
type UpdateInput = z.infer<typeof cliLibraryUpdateSchema>;

@Injectable()
export class CliLibraryAuthoring {
  constructor(
    private readonly db: DataSource,
    private readonly authority: CliLibraryAuthority,
    private readonly permissions: PermissionsService,
    private readonly operations: CliOperations,
    private readonly combinations: ComponentCombinationsService,
    private readonly custom: CustomComponentsService,
    private readonly codePolicy: CustomComponentCodePolicyService,
    private readonly imports: CliImports,
  ) {}

  async read(key: CliCredential, kind: CliLibraryKind, id: string) {
    const user = await this.actor(key, kind);
    const component = await this.editable(user, kind, id, this.db.manager);
    return this.metadata(component, kind);
  }

  async list(key: CliCredential, kind: CliLibraryKind, keyword: string | undefined, paging: Pagination) {
    const user = await this.actor(key, kind);
    const where = { status: Not<Component['status']>('archived'), ...(this.permissions.isSuperAdmin(user) ? {} : { createdBy: user.id }) };
    const manager = this.db.manager;
    const rows = kind === 'combination'
      ? await manager.find(ComponentCombination, { where })
      : await manager.find(CustomComponent, { where });
    const search = keyword?.toLowerCase();
    return paginate(rows.filter(({ name, description }) => !search || name.toLowerCase().includes(search) ||
      description?.toLowerCase().includes(search)).map((component) => this.metadata(component, kind)), paging, row => row.componentId);
  }

  create(key: CliCredential, input: CreateInput) {
    return this.operations.runLibrary(key, input.kind, 'library.create', input.operationId, input, async (active, user, manager) => {
      if (input.kind === 'combination') await this.checkDefinition(active, input.definition, manager);
      const saved = input.kind === 'combination'
        ? await this.combinations.create(input, user, manager)
        : await this.custom.create(input, user, manager, true);
      return { ...this.metadata(saved, input.kind), status: 'succeeded', action: 'library.create', operationId: input.operationId };
    });
  }

  update(key: CliCredential, id: string, input: UpdateInput) {
    return this.operations.runLibrary(key, input.kind, 'library.update', input.operationId, { id, input }, async (active, user, manager) => {
      const current = await this.editable(user, input.kind, id, manager);
      this.assertState(current, input.expectedStateHash);
      if (input.kind === 'combination') await this.checkDefinition(active, input.definition, manager);
      const saved = input.kind === 'combination'
        ? await this.combinations.update(id, { ...input, expectedRevisionToken: input.expectedStateHash }, user, manager)
        : await this.custom.update(id, { ...input, agentGenerated: true }, user, manager);
      return { ...this.metadata(saved, input.kind), status: 'succeeded', action: 'library.update', operationId: input.operationId };
    });
  }

  async plan(key: CliCredential, input: z.infer<typeof cliLibraryPublishPlanSchema>, manager: EntityManager): Promise<PublishEffect> {
    const user = await this.actor(key, input.libraryKind);
    const component = await this.editable(user, input.libraryKind, input.componentId, manager);
    this.assertState(component, input.expectedStateHash);
    await this.validatePublishable(key, component, manager);
    return {
      action: 'library.publish', libraryKind: input.libraryKind, componentId: component.id,
      componentName: component.name, currentVersion: component.version, nextVersion: component.version + 1,
      baselineHash: input.expectedStateHash, ownerId: component.createdBy,
    };
  }

  async assertPlan(key: CliCredential, effect: PublishEffect, manager: EntityManager) {
    const user = await this.actor(key, effect.libraryKind);
    const component = await this.editable(user, effect.libraryKind, effect.componentId, manager);
    this.assertState(component, effect.baselineHash);
    await this.validatePublishable(key, component, manager);
  }

  async review(userId: string, effect: PublishEffect) {
    const user = await this.authority.actor(userId, effect.libraryKind);
    if (user.id !== effect.ownerId && !this.permissions.isSuperAdmin(user)) {
      throw cliError(404, 'APPROVAL_NOT_FOUND', '找不到该审批请求');
    }
    return user;
  }

  async publish(key: CliCredential, reviewer: User, effect: PublishEffect, manager: EntityManager) {
    await this.assertPlan(key, effect, manager);
    const { libraryKind, componentId, baselineHash } = effect;
    const saved = libraryKind === 'combination'
      ? await this.combinations.publish(componentId, reviewer, baselineHash, manager)
      : await this.custom.publish(componentId, reviewer, baselineHash, manager);
    return { componentId, version: saved.version, stateHash: this.stateHash(saved) };
  }

  actor(key: CliCredential, kind: CliLibraryKind) {
    requireCliScope(key, libraryScope(kind));
    return this.authority.actor(key.userId, kind);
  }

  private metadata(component: Component, libraryKind: CliLibraryKind): Omit<CliLibraryWriteReceipt, 'status' | 'operationId' | 'action'> {
    return {
      libraryKind, componentId: component.id, name: component.name, version: component.version,
      componentStatus: component.status, description: component.description, stateHash: this.stateHash(component),
    };
  }

  private stateHash(component: Component) {
    return component instanceof ComponentCombination ? this.combinations.revisionToken(component) : this.custom.hashState(component);
  }

  private assertState(component: Component, expected: string | undefined) {
    if (this.stateHash(component) !== expected) throw cliError(409, 'LIBRARY_STATE_CHANGED', '组件草稿已变化，请重新读取当前状态');
  }

  private async editable(user: User, kind: CliLibraryKind, id: string, manager: EntityManager): Promise<Component> {
    const options = {
      where: { id },
      ...(manager.queryRunner?.isTransactionActive ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    };
    const component = kind === 'combination'
      ? await manager.findOne(ComponentCombination, options)
      : await manager.findOne(CustomComponent, options);
    if (!component || component.status === 'archived' ||
        (!this.permissions.isSuperAdmin(user) && component.createdBy !== user.id)) {
      throw cliError(404, 'RESOURCE_NOT_FOUND', '组件不存在或当前账号无法管理');
    }
    return component;
  }

  private async validatePublishable(key: CliCredential, component: Component, manager: EntityManager) {
    if (component.status !== 'draft') throw cliError(409, 'LIBRARY_DRAFT_REQUIRED', '请选择待发布的组件草稿');
    if (component instanceof ComponentCombination) {
      const items: unknown = component.definition?.components;
      if (!Array.isArray(items) || !items.length) throw cliError(422, 'LIBRARY_COMPONENT_UNAVAILABLE', '组合至少需要一个可用组件');
      await this.checkDefinition(key, component.definition, manager);
      return;
    }
    this.codePolicy.assertSafe({ ...component, manifest: component.manifest ?? {} });
  }

  private async checkDefinition(key: CliCredential, definition: Record<string, unknown> | null | undefined, manager: EntityManager) {
    if (!definition || !Object.hasOwn(definition, 'components')) return;
    if (!Array.isArray(definition.components)) throw cliError(422, 'LIBRARY_COMPONENT_UNAVAILABLE', '组合组件列表格式有误');
    validateTree(definition.components);
    await this.imports.checkReferences(key, manager, {}, [{ componentList: definition.components }], 'library');
  }
}
