import { Injectable } from '@nestjs/common';
import type { CliLibraryInsert, cliCombinationSourceSchema, cliLibraryKindSchema } from '@w3d/contracts/schemas';
import type { PublishedCombinationSource, PublishedCustomSource, ScreenComponent } from '@w3d/screen-core/author-library';
import { DataSource, type EntityManager } from 'typeorm';
import type { z } from 'zod';
import { ComponentCombinationsService } from '../component-combinations/component-combinations.service';
import { ComponentCombination } from '../component-combinations/entities/component-combination.entity';
import { ComponentCombinationVersion } from '../component-combinations/entities/component-combination-version.entity';
import { CustomComponentsService } from '../custom-components/custom-components.service';
import { CustomComponent } from '../custom-components/entities/custom-component.entity';
import { CustomComponentVersion } from '../custom-components/entities/custom-component-version.entity';
import { publicComponentEntries } from '../component-catalog/catalog';
import builtinCombinations from '../component-catalog/builtin-combinations.generated.json';
import { projectRequestHash } from '../projects/project-creation-requests';
import type { CliCredential } from './entities';
import { CliImports } from './imports';
import { paginate, type Pagination } from './pagination';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

type Kind = z.infer<typeof cliLibraryKindSchema>;
type Source = z.infer<typeof cliCombinationSourceSchema>;
type BuiltinCombination = ReturnType<typeof import('@w3d/screen-core/author-library').buildBuiltinCombination>;
type Parent = { id: string; name: string; description: string | null; version: number; status: string; publishedAt: Date | null };
type Snapshot = {
  id: string; name: string; description: string | null; version: number; kind: Kind; createdAt?: Date;
  definition?: PublishedCombinationSource['definition'];
  custom?: PublishedCustomSource;
};
type LibraryListItem = Pick<Snapshot, 'id' | 'name' | 'description' | 'version' | 'kind'> & { source?: 'builtin' };
export type LibraryReference = Pick<Snapshot, 'kind' | 'id' | 'version'> & { digest: string };
export type LibraryBindings = {
  items: ReadonlyMap<string, Snapshot>;
  factories: typeof import('@w3d/screen-core/author-library');
};

const allowedTypes = new Set(publicComponentEntries.filter(({ metadata }) => !metadata.disabled).map(({ metadata }) => metadata.key));
const builtins = new Map((builtinCombinations as BuiltinCombination[]).map(item => [item.id, item]));
const unsafeTree = () => cliError(422, 'LIBRARY_COMPONENT_UNAVAILABLE', '发布组合包含不可用组件或无法复用的组件结构');
const missing = () => cliError(404, 'RESOURCE_NOT_FOUND', '发布组件或指定版本不存在');

export function isLibraryInsert(operation: { op: string }): operation is CliLibraryInsert {
  return operation.op === 'page.combination.insert' || operation.op === 'page.custom-component.insert';
}

function targetOf(operation: CliLibraryInsert) {
  const kind: Kind = operation.op === 'page.combination.insert' ? 'combination' : 'custom-component';
  return { ...operation.targetVersion, kind };
}

function referenceKey({ kind, id, version }: Pick<LibraryReference, 'kind' | 'id' | 'version'>) {
  return [kind, id, version].join('/');
}

function reference(snapshot: Snapshot): LibraryReference {
  const { id, version, kind } = snapshot;
  return { id, version, kind, digest: projectRequestHash(snapshot) };
}

function metadata(snapshot: Snapshot) {
  const { id, version, kind, name, description, createdAt } = snapshot;
  const builtin = kind === 'combination' && builtins.get(id);
  if (builtin) {
    const { bounds, block, components } = builtin.definition;
    const types = new Set<string>();
    const visit = (items: ScreenComponent[]) => {
      for (const item of items) {
        if (item.key) types.add(item.key);
        if (item.childrenList) visit(item.childrenList);
      }
    };
    visit(components);
    return { id, version, kind, name, description, source: 'builtin', bounds, componentTypes: [...types],
      block: { key: block.key, slots: block.slots,
        parameters: block.parameters.map(({ key, label, type, values }) => ({ key, label, type, values })),
        channels: block.channels.map(({ key, type, name }) => ({ key, type, name })),
        events: block.events.map(({ key, label, triggerKey }) => ({ key, label, triggerKey })),
      } };
  }
  return { id, version, kind, name, description, createdAt };
}

export function validateTree(components: unknown[]): asserts components is ScreenComponent[] {
  const ids = new Set<string>();
  const visit = (children: unknown[], depth: number) => {
    if (depth > 32) throw unsafeTree();
    for (const item of children) {
      const node = item as Partial<ScreenComponent> | null;
      if (!node || typeof node.id !== 'string' || !node.id || ids.has(node.id) ||
          !node.option || typeof node.option !== 'object' || Array.isArray(node.option) ||
          !node.attr || ![node.attr.x, node.attr.y, node.attr.w, node.attr.h].every(Number.isFinite)) throw unsafeTree();
      ids.add(node.id);
      const type = String(node.key || node.chartConfig?.key || '');
      if (node.isGroup !== true && !allowedTypes.has(type)) throw unsafeTree();
      for (const list of [node.groupList, node.childrenList]) {
        if (list === undefined) continue;
        if (!Array.isArray(list)) throw unsafeTree();
        visit(list, depth + 1);
      }
    }
  };
  visit(components, 0);
}

export function materializeLibraryComponent(
  bindings: LibraryBindings, operation: CliLibraryInsert,
  document: Parameters<LibraryBindings['factories']['createCombinationGroup']>[1],
  createId: () => string,
) {
  const source = bindings.items.get(referenceKey(targetOf(operation)));
  if (!source) throw missing();
  const library = reference(source);
  const { position } = operation;
  if (source.definition) {
    const component = bindings.factories.createCombinationGroup({ name: source.name, definition: source.definition }, document, createId, position);
    return { component, library };
  }
  const component = bindings.factories.createCustomInstance(source.custom!, createId());
  if (position) Object.assign(component.attr, position);
  return { component, library };
}

@Injectable()
export class CliLibrary {
  constructor(
    private readonly db: DataSource,
    private readonly access: CliProjectAccess,
    private readonly combinations: ComponentCombinationsService,
    private readonly custom: CustomComponentsService,
    private readonly imports: CliImports,
  ) {}

  async list(key: CliCredential, projectId: string, kind: Kind, keyword: string | undefined, paging: Pagination, source: Source = 'published') {
    await this.access.require(key, projectId);
    if (kind !== 'combination' && source !== 'published') throw cliError(400, 'INVALID_ARGUMENT', '只有组合目录支持内置来源');
    const published = source === 'builtin' ? [] : kind === 'combination' ? await this.combinations.findPublished(true) : await this.custom.findPublished(true);
    const rows: LibraryListItem[] = published.filter(({ version }) => version > 0)
      .map(({ id, name, description, version }) => ({ id, name, description, version, kind }));
    if (source !== 'published') {
      for (const { id, name, description, version } of builtins.values()) {
        rows.push({ id, name, description, version, kind, source: 'builtin' });
      }
    }
    const term = keyword?.toLowerCase();
    return paginate(rows.filter(item => !term ||
      [item.name, item.description, item.source === 'builtin' ? item.id : null]
        .some(value => value?.toLowerCase().includes(term))), paging, item => item.id);
  }

  async get(key: CliCredential, projectId: string, kind: Kind, id: string, version?: number) {
    await this.access.require(key, projectId);
    const source = await this.snapshot(kind, id, version);
    return metadata(source);
  }

  async versions(key: CliCredential, projectId: string, kind: Kind, id: string, { page, limit }: { page: number; limit: number }) {
    await this.access.require(key, projectId);
    if (kind === 'combination' && id.startsWith('builtin:')) {
      const source = this.builtinSnapshot(id);
      return { items: page === 1 ? [metadata(source)] : [], total: 1, page, limit };
    }
    const parent = await this.parent(kind, id, this.db.manager);
    const options = { order: { version: 'DESC' as const }, take: limit, skip: (page - 1) * limit };
    if (kind === 'combination') {
      const [rows, total] = await this.db.manager.findAndCount(ComponentCombinationVersion, { ...options, where: { combinationId: id } });
      return { items: rows.map((row) => metadata(this.combinationSnapshot(parent, row))), total, page, limit };
    }
    const [rows, total] = await this.db.manager.findAndCount(CustomComponentVersion, { ...options, where: { componentId: id } });
    return { items: rows.map((row) => metadata(this.customSnapshot(parent, row))), total, page, limit };
  }

  async prepare(key: CliCredential, operations: CliLibraryInsert[]): Promise<LibraryBindings | undefined> {
    if (!operations.length) return;
    const items = new Map<string, Snapshot>();
    for (const operation of operations) {
      const target = targetOf(operation), id = referenceKey(target);
      if (items.has(id)) continue;
      const snapshot = await this.snapshot(target.kind, target.id, target.version);
      await this.validateSource(key, snapshot, this.db.manager);
      items.set(id, snapshot);
    }
    const factories = await import('@w3d/screen-core/author-library');
    return { items, factories };
  }

  async verify(key: CliCredential, references: LibraryReference[], manager: EntityManager) {
    const byKey = new Map(references.map((item) => [referenceKey(item), item]));
    for (const id of [...byKey.keys()].sort()) {
      const item = byKey.get(id)!;
      const snapshot = await this.snapshot(item.kind, item.id, item.version, manager);
      if (reference(snapshot).digest !== item.digest) {
        throw cliError(409, 'LIBRARY_VERSION_CHANGED', '组件版本与预检结果不一致');
      }
      await this.validateSource(key, snapshot, manager);
    }
  }

  private async validateSource(key: CliCredential, snapshot: Snapshot, manager: EntityManager) {
    if (snapshot.definition) {
      validateTree(snapshot.definition.components);
      await this.imports.checkReferences(key, manager, {}, [{ componentList: snapshot.definition.components }], 'library');
    }
  }

  private async parent(kind: Kind, id: string, manager: EntityManager): Promise<Parent> {
    const options = {
      where: { id },
      ...(manager.queryRunner?.isTransactionActive ? { lock: { mode: 'pessimistic_read' as const } } : {}),
    };
    const value = kind === 'combination'
      ? await manager.findOne(ComponentCombination, options)
      : await manager.findOne(CustomComponent, options);
    if (!value || value.status === 'archived' || (!value.publishedAt && value.status !== 'published') || value.version < 1) throw missing();
    return value;
  }

  private async snapshot(kind: Kind, id: string, version?: number, manager = this.db.manager) {
    if (kind === 'combination' && id.startsWith('builtin:')) return this.builtinSnapshot(id, version);
    const parent = await this.parent(kind, id, manager);
    const selected = version ?? parent.version;
    const lock = manager.queryRunner?.isTransactionActive ? { lock: { mode: 'pessimistic_read' as const } } : {};
    if (kind === 'combination') {
      const row = await manager.findOne(ComponentCombinationVersion, { where: { combinationId: id, version: selected }, ...lock });
      if (!row) throw missing();
      return this.combinationSnapshot(parent, row);
    }
    const row = await manager.findOne(CustomComponentVersion, { where: { componentId: id, version: selected }, ...lock });
    if (!row) throw missing();
    return this.customSnapshot(parent, row);
  }

  private builtinSnapshot(id: string, version?: number): Snapshot {
    const source = builtins.get(id);
    if (!source || version !== undefined && source.version !== version) throw missing();
    const { name, description, definition } = source;
    return { id, kind: 'combination', version: source.version, name, description, definition };
  }

  private combinationSnapshot(parent: Parent, row: ComponentCombinationVersion): Snapshot {
    const { name, description, definition, createdAt } = this.combinations.versionView(row);
    const current = parent.status === 'published' && parent.version === row.version;
    return {
      id: parent.id, kind: 'combination', version: row.version, createdAt,
      name: name ?? (current ? parent.name : '组件组合 v' + row.version),
      description: description === undefined ? current ? parent.description : null : description,
      definition: definition as PublishedCombinationSource['definition'],
    };
  }

  private customSnapshot(parent: Parent, row: CustomComponentVersion): Snapshot {
    const { name, description, template, script, style, manifest, createdAt } = this.custom.versionView(row);
    const current = parent.status === 'published' && parent.version === row.version;
    const title = name ?? (current ? parent.name : '自定义组件 v' + row.version);
    return {
      id: parent.id, kind: 'custom-component', version: row.version, name: title, createdAt,
      description: description === undefined ? current ? parent.description : null : description,
      custom: { id: parent.id, name: title, template, script, style, manifest },
    };
  }
}
