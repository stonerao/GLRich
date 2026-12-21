import 'reflect-metadata';
import { mkdir, open, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import dataSource from '../database/data-source';

type FieldKind = 'json' | 'text';

type MigrationTarget = {
  entity: string;
  fields: Record<string, FieldKind>;
};

type BackupRecord = {
  entity: string;
  table: string;
  primaryKey: Record<string, unknown>;
  original: Record<string, unknown>;
};

type TargetStats = {
  scannedRows: number;
  changedRows: number;
  changedFields: number;
  replacements: number;
};

const TARGETS: MigrationTarget[] = [
  { entity: 'Project', fields: { description: 'text', config: 'json' } },
  { entity: 'ProjectPage', fields: { contentJson: 'json' } },
  { entity: 'ProjectRelease', fields: { pageFolders: 'json', configSnapshot: 'json' } },
  { entity: 'ProjectReleasePage', fields: { contentJson: 'json' } },
  { entity: 'ProjectShare', fields: { routeNavConfig: 'json' } },
  { entity: 'ProjectTemplate', fields: { tags: 'json' } },
  { entity: 'ProjectCommunityItem', fields: { tags: 'json' } },
  {
    entity: 'CustomComponent',
    fields: { description: 'text', template: 'text', script: 'text', style: 'text', manifest: 'json' },
  },
  {
    entity: 'CustomComponentVersion',
    fields: { template: 'text', script: 'text', style: 'text', manifest: 'json', summary: 'text' },
  },
  { entity: 'ComponentCombination', fields: { description: 'text', definition: 'json' } },
  { entity: 'ComponentCombinationVersion', fields: { definition: 'json', summary: 'text' } },
  { entity: 'AiSkill', fields: { description: 'text', systemPrompt: 'text', outputRules: 'json' } },
  { entity: 'Conversation', fields: { metadata: 'json' } },
  { entity: 'Message', fields: { content: 'text', context: 'json', metadata: 'json' } },
  {
    entity: 'DataTransformMatchSample',
    fields: { userPrompt: 'text', fallbackValue: 'json', metadata: 'json' },
  },
  { entity: 'AgentRun', fields: { inputText: 'text', contextJson: 'json', planJson: 'json', resultSummary: 'text' } },
  { entity: 'AgentStep', fields: { inputJson: 'json', resultJson: 'json' } },
  { entity: 'AgentEvent', fields: { payloadJson: 'json' } },
  { entity: 'AgentOutbox', fields: { payloadJson: 'json' } },
  { entity: 'AgentSnapshot', fields: { contentJson: 'json' } },
  {
    entity: 'DataAccess',
    fields: { httpConfig: 'json', inputParams: 'json', outputFields: 'json', blueprintData: 'json', remark: 'text' },
  },
  { entity: 'DataAccessGroup', fields: { remark: 'text' } },
  { entity: 'FileSourceTable', fields: { columns: 'json', remark: 'text' } },
  { entity: 'FileSource', fields: { remark: 'text' } },
  { entity: 'DbSource', fields: { remark: 'text' } },
  { entity: 'Resource', fields: { metadata: 'json' } },
];

type BrandReplacement = {
  pattern: RegExp;
  replacement: string;
};

const LEGACY_LOWER = ['v', 'f', 'd'].join('');
const LEGACY_UPPER = LEGACY_LOWER.toUpperCase();

const REPLACEMENTS: ReadonlyArray<BrandReplacement> = [
  { pattern: new RegExp(`__${LEGACY_UPPER}_`, 'g'), replacement: '__GLRICH_' },
  { pattern: new RegExp(`__${LEGACY_LOWER}(?=[A-Z_])`, 'g'), replacement: '__glRich' },
  { pattern: new RegExp(`X-${LEGACY_UPPER}-`, 'g'), replacement: 'X-GLRICH-' },
  { pattern: new RegExp(`${LEGACY_UPPER}_`, 'g'), replacement: 'GLRICH_' },
  { pattern: new RegExp(`\\b${LEGACY_UPPER}\\b`, 'g'), replacement: 'glRich' },
  { pattern: new RegExp(`\\b${LEGACY_UPPER[0]}${LEGACY_LOWER.slice(1)}(?=[A-Z])`, 'g'), replacement: 'GlRich' },
  { pattern: new RegExp(`@${LEGACY_LOWER}(?=[/.-])`, 'g'), replacement: '@glrich' },
  { pattern: new RegExp(`packages/${LEGACY_LOWER}(?=[/\\\\])`, 'g'), replacement: 'packages/glrich' },
  { pattern: new RegExp(`/${LEGACY_LOWER}(?=[/])`, 'g'), replacement: '/glrich' },
  { pattern: new RegExp(`${LEGACY_LOWER}(?=(?:-viewer|-base-runtime|-custom-|[-:.][a-z]))`, 'g'), replacement: 'glrich' },
  { pattern: new RegExp(`([.#-])${LEGACY_LOWER}(?=-)`, 'g'), replacement: '$1glrich' },
  { pattern: new RegExp(`\\b${LEGACY_LOWER}\\b`, 'g'), replacement: 'glrich' },
];

function parseArguments(argv: string[]) {
  const apply = argv.includes('--apply');
  const unknown = argv.filter((item) => item !== '--apply' && !item.startsWith('--backup-dir='));
  if (unknown.length) {
    throw new Error(`未知参数: ${unknown.join(', ')}。仅支持 --apply 和 --backup-dir=<目录>`);
  }
  const backupArg = argv.find((item) => item.startsWith('--backup-dir='));
  const backupDir = resolve(backupArg?.slice('--backup-dir='.length) || 'runtime/migration-backups');
  return { apply, backupDir };
}

function replaceBrandText(value: string): { value: string; replacements: number } {
  let next = value;
  let replacements = 0;
  for (const { pattern, replacement } of REPLACEMENTS) {
    next = next.replace(pattern, (...args) => {
      replacements += 1;
      return replacement.replace(/\$(\d+)/g, (_match, index) => String(args[Number(index)] ?? ''));
    });
  }
  return { value: next, replacements };
}

function migrateJsonValue(value: unknown): { value: unknown; replacements: number; changed: boolean } {
  if (typeof value === 'string') {
    const migrated = replaceBrandText(value);
    return { value: migrated.value, replacements: migrated.replacements, changed: migrated.value !== value };
  }
  if (Array.isArray(value)) {
    let replacements = 0;
    let changed = false;
    const next = value.map((item) => {
      const migrated = migrateJsonValue(item);
      replacements += migrated.replacements;
      changed ||= migrated.changed;
      return migrated.value;
    });
    return { value: changed ? next : value, replacements, changed };
  }
  if (!value || typeof value !== 'object') {
    return { value, replacements: 0, changed: false };
  }

  let replacements = 0;
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const migratedKey = replaceBrandText(key);
    const migratedChild = migrateJsonValue(child);
    replacements += migratedKey.replacements + migratedChild.replacements;
    changed ||= migratedKey.value !== key || migratedChild.changed;
    if (Object.prototype.hasOwnProperty.call(next, migratedKey.value)) {
      throw new Error(`JSON key collision after glRich rename: ${key} -> ${migratedKey.value}`);
    }
    next[migratedKey.value] = migratedChild.value;
  }
  return { value: changed ? next : value, replacements, changed };
}

function migrateField(value: unknown, kind: FieldKind) {
  if (value === null || value === undefined) {
    return { value, replacements: 0, changed: false };
  }
  if (kind === 'text') {
    if (typeof value !== 'string') throw new Error(`Expected text value, received ${typeof value}`);
    const migrated = replaceBrandText(value);
    return { value: migrated.value, replacements: migrated.replacements, changed: migrated.value !== value };
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      const migrated = migrateJsonValue(parsed);
      return {
        value: migrated.changed ? JSON.stringify(migrated.value) : value,
        replacements: migrated.replacements,
        changed: migrated.changed,
      };
    } catch {
      throw new Error('JSON business field contains invalid JSON text');
    }
  }
  return migrateJsonValue(value);
}

async function main() {
  const { apply, backupDir } = parseArguments(process.argv.slice(2));
  await dataSource.initialize();

  const totals: TargetStats = { scannedRows: 0, changedRows: 0, changedFields: 0, replacements: 0 };
  const perTarget: Array<{ entity: string; table: string } & TargetStats> = [];
  const changes: Array<{
    target: MigrationTarget;
    metadata: (typeof dataSource.entityMetadatas)[number];
    primaryKey: Record<string, unknown>;
    patch: Record<string, unknown>;
    original: Record<string, unknown>;
  }> = [];

  try {
    for (const target of TARGETS) {
      const metadata = dataSource.entityMetadatas.find((item) => item.name === target.entity);
      if (!metadata) throw new Error(`未找到迁移实体: ${target.entity}`);
      const primaryProperties = metadata.primaryColumns.map((column) => column.propertyName);
      if (!primaryProperties.length) throw new Error(`迁移实体缺少主键: ${target.entity}`);

      for (const property of Object.keys(target.fields)) {
        if (!metadata.columns.some((column) => column.propertyName === property)) {
          throw new Error(`迁移白名单字段不存在: ${target.entity}.${property}`);
        }
      }

      const selectedProperties = [...primaryProperties, ...Object.keys(target.fields)];
      const repository = dataSource.getRepository(metadata.target);
      const rows = await repository
        .createQueryBuilder('row')
        .select(selectedProperties.map((property) => `row.${property}`))
        .getMany();
      const stats: TargetStats = { scannedRows: rows.length, changedRows: 0, changedFields: 0, replacements: 0 };

      for (const row of rows as Record<string, unknown>[]) {
        const patch: Record<string, unknown> = {};
        const original: Record<string, unknown> = {};
        for (const [property, kind] of Object.entries(target.fields)) {
          let migrated: ReturnType<typeof migrateField>;
          try {
            migrated = migrateField(row[property], kind);
          } catch (error) {
            const primaryKey = Object.fromEntries(primaryProperties.map((key) => [key, row[key]]));
            const reason = error instanceof Error ? error.message : String(error);
            throw new Error(
              `迁移字段失败: ${target.entity}.${property}, primaryKey=${JSON.stringify(primaryKey)}: ${reason}`,
            );
          }
          if (!migrated.changed) continue;
          patch[property] = migrated.value;
          original[property] = row[property];
          stats.changedFields += 1;
          stats.replacements += migrated.replacements;
        }
        if (!Object.keys(patch).length) continue;
        const primaryKey = Object.fromEntries(primaryProperties.map((property) => [property, row[property]]));
        stats.changedRows += 1;
        changes.push({ target, metadata, primaryKey, patch, original });
      }

      totals.scannedRows += stats.scannedRows;
      totals.changedRows += stats.changedRows;
      totals.changedFields += stats.changedFields;
      totals.replacements += stats.replacements;
      perTarget.push({ entity: target.entity, table: metadata.tablePath, ...stats });
    }

    console.table(perTarget.filter((item) => item.changedRows > 0));
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', totals }, null, 2));

    if (!apply || !changes.length) return;

    await mkdir(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const finalBackupPath = resolve(backupDir, `glrich-brand-content-${stamp}-${randomUUID()}.jsonl`);
    const temporaryBackupPath = `${finalBackupPath}.tmp`;
    const backupHandle = await open(temporaryBackupPath, 'wx', 0o600);
    try {
      await backupHandle.write(`${JSON.stringify({
        format: 'glrich-brand-content-backup/v1',
        createdAt: new Date().toISOString(),
        replacements: REPLACEMENTS.map(({ pattern, replacement }) => ({
          pattern: pattern.source,
          flags: pattern.flags,
          replacement,
        })),
        recordCount: changes.length,
      })}\n`);
      for (const change of changes) {
        const record: BackupRecord = {
          entity: change.target.entity,
          table: change.metadata.tablePath,
          primaryKey: change.primaryKey,
          original: change.original,
        };
        await backupHandle.write(`${JSON.stringify(record)}\n`);
      }
    } finally {
      await backupHandle.close();
    }
    await rename(temporaryBackupPath, finalBackupPath);

    await dataSource.transaction(async (manager) => {
      for (const change of changes) {
        await manager.getRepository(change.metadata.target).update(change.primaryKey, change.patch);
      }
    });
    console.log(`迁移完成。事务已提交，备份文件: ${finalBackupPath}`);
  } finally {
    if (dataSource.isInitialized) await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
