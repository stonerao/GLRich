import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { DataModelGroup } from '../../data-model/entities/group';
import { DataModel } from '../../data-model/entities/model';
import { DbSource } from '../entities/db-source.entity';
import { codeKey, type PackageRequest, type PortableSource } from './contract';

type Action = 'create' | 'rename' | 'overwrite' | 'skip';
type ModelPlan = { code: string; model: PortableSource['models'][number]; action: Action; current?: DataModel };
export type SourcePlan = {
  source: PortableSource;
  code: string;
  action: Action;
  current?: DbSource;
  groups: Map<string, DataModelGroup>;
  models: ModelPlan[];
};

export function sourceRevision(source: DbSource) {
  return [source.id, source.updatedAt, source.dbCode, source.dbName, source.dbType, source.host,
    source.port, source.username, source.database, source.remark, source.status];
}

async function availableCode(
  base: string, occupied: Set<string>, existing: DbSource | DataModel | null,
  lookup: (code: string) => Promise<DbSource | DataModel | null>,
) {
  let candidate = base, next = 2, found = existing;
  while (occupied.has(codeKey(candidate)) || found) {
    const suffix = '_' + next++;
    candidate = base.slice(0, 100 - suffix.length) + suffix;
    found = await lookup(candidate);
  }
  occupied.add(codeKey(candidate));
  return candidate;
}

async function planModels(
  source: PortableSource, current: DbSource | undefined, strategy: PackageRequest['strategy'],
  lookup: (code: string) => Promise<DataModel | null>, occupied: Set<string>,
): Promise<ModelPlan[]> {
  const plans: ModelPlan[] = [];
  for (const model of source.models) {
    const key = codeKey(model.modelCode), existing = await lookup(model.modelCode);
    if (strategy === 'OVERWRITE' && current && existing?.datasourceId === current.id) {
      occupied.add(codeKey(existing.modelCode));
      plans.push({ model, code: existing.modelCode, action: 'overwrite', current: existing });
    } else if (strategy === 'SKIP' && (existing || occupied.has(key))) {
      plans.push({ model, code: model.modelCode, action: 'skip' });
    } else {
      const code = await availableCode(model.modelCode, occupied, existing, lookup);
      plans.push({ model, code, action: code === model.modelCode ? 'create' : 'rename' });
    }
  }
  return plans;
}

export async function planImport(input: PackageRequest, manager: EntityManager, ownerId: string) {
  const lookupSource = (dbCode: string) => manager.findOne(DbSource, { where: { ownerId, dbCode } });
  const lookupModel = (modelCode: string) => manager.findOne(DataModel, { where: { ownerId, modelCode } });
  const sourceCodes = new Set<string>(), modelCodes = new Set<string>();
  const targets = new Set<string>();
  const items: SourcePlan[] = [];
  for (const source of input.package.sources) {
    const base = source.connection.dbCode, key = codeKey(base), match = await lookupSource(base);
    if (input.strategy === 'SKIP' && (match || sourceCodes.has(key))) {
      items.push({ source, code: match?.dbCode ?? base, action: 'skip', groups: new Map(), models: [] });
      continue;
    }
    const current = input.strategy === 'OVERWRITE' && match && !targets.has(match.id) ? match : undefined;
    const code = current?.dbCode ?? await availableCode(base, sourceCodes, match, lookupSource);
    if (current) {
      targets.add(current.id);
      sourceCodes.add(codeKey(code));
    }
    const action = current ? 'overwrite' : code === base ? 'create' : 'rename';
    const groups = new Map<string, DataModelGroup>();
    if (current) {
      for (const incoming of source.groups) {
        const group = await manager.findOne(DataModelGroup, {
          where: { ownerId, datasourceId: current.id, groupName: incoming.groupName },
        });
        if (group) groups.set(incoming.groupName, group);
      }
    }
    const models = await planModels(source, current, input.strategy, lookupModel, modelCodes);
    items.push({ source, code, action, current, groups, models });
  }
  const facts = items.map(item => [item.code, item.action, item.current && sourceRevision(item.current),
    [...item.groups.values()].map(group => [group.id, group.updatedAt]).sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
    item.models.map(model => [model.code, model.action, model.current?.id, model.current?.version])]);
  const fingerprint = createHash('sha256').update(JSON.stringify([input.package, input.strategy, facts])).digest('hex');
  const rows = items.map(item => ({
    sourceRef: item.source.sourceRef, dbCode: item.source.connection.dbCode, dbName: item.source.connection.dbName,
    dbType: item.source.connection.dbType, targetCode: item.code, action: item.action,
    groupCount: item.action === 'skip' ? 0 : item.source.groups.length,
    models: item.models.map(model => ({ name: model.model.modelName, code: model.model.modelCode, targetCode: model.code, action: model.action })),
  }));
  return { items, rows, fingerprint };
}
