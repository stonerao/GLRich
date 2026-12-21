import { ForbiddenException, Injectable } from '@nestjs/common';
import type { cliDataSourceKindSchema, cliModelSourceKindSchema } from '@w3d/contracts/schemas';
import type { z } from 'zod';
import { ModelSourceService } from '../data-model/source';
import { normalizeModelDefinition } from '../data-model/types';
import type { CliCredential } from './entities';
import { paginate, type Pagination } from './pagination';
import { CliProjectAccess } from './project-access';
import { cliError } from './protocol';

export type SourceKind = z.infer<typeof cliDataSourceKindSchema>;
type TableKind = z.infer<typeof cliModelSourceKindSchema>;

@Injectable()
export class CliDataSources {
  constructor(private readonly access: CliProjectAccess, private readonly sources: ModelSourceService) {}

  private async entries(key: CliCredential, projectId: string) {
    await this.access.require(key, projectId, 'data:source-read');
    return (await this.sources.list({ id: key.userId })).map(source => ({
      id: source.id, name: source.datasourceName, kind: source.sourceType,
      type: source.datasourceType, enabled: source.status === 1,
      shared: 'shared' in source && source.shared === true,
    }));
  }

  async list(key: CliCredential, projectId: string, kind: SourceKind | undefined, page: Pagination) {
    const sources = await this.entries(key, projectId);
    return paginate(kind ? sources.filter(source => source.kind === kind) : sources, page, source => source.kind + ':' + source.id);
  }

  async get(key: CliCredential, projectId: string, id: string, kind: SourceKind) {
    const entry = (await this.entries(key, projectId)).find(source => source.id === id && source.kind === kind);
    if (!entry) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据源不存在或不可见');
    return entry;
  }

  async schema(key: CliCredential, projectId: string, id: string, kind: TableKind, table: string | undefined, page: Pagination) {
    const entry = await this.get(key, projectId, id, kind);
    if (!entry.enabled) throw cliError(409, 'DATA_SOURCE_DISABLED', '数据源已停用');
    const user = { id: key.userId };
    const definition = normalizeModelDefinition({ modelName: '字段元数据', modelType: 'DETAIL', datasourceId: id, sourceType: kind });
    try {
      const tables = await this.sources.tableOptions({ ...definition, qualified: true }, user);
      if (table === undefined) return { ...entry, tables: paginate(tables, page, item => item.value) };
      if (!tables.some(item => item.value === table)) {
        throw cliError(404, 'DATA_SOURCE_TABLE_NOT_FOUND', '数据源未声明目标表');
      }
      const fields = await this.sources.withConnection(definition, {}, user, source => source.columns(table));
      return {
        ...entry, table,
        fields: paginate(fields.map(({ name, type, nullable }) => ({ name, type, nullable })), page, item => item.name),
      };
    } catch (error) {
      if (error instanceof ForbiddenException) throw cliError(404, 'RESOURCE_NOT_FOUND', '数据源不存在或不可见');
      throw error;
    }
  }
}
