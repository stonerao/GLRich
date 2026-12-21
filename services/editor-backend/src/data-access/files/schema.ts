import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import type {
  UpdateFileSourceDataDto,
  UpdateFileSheetDto,
} from '../dto/file-source.dto';
import type {
  FileSourceService,
  NormalizedColumn,
} from '../file-source.service';
import { indexColumn, quote } from './sql';
import type { SheetUpdate } from './types';

export function planSchema(
  files: FileSourceService,
  existing: NormalizedColumn[],
  incoming: NormalizedColumn[],
  config: UpdateFileSheetDto,
  dto: UpdateFileSourceDataDto,
  key: string,
) {
  const drop = config.dropColumns || [],
    removed = existing.filter((column) => drop.includes(column.dbColumnName));
  if (removed.length !== drop.length)
    throw new BadRequestException('删除字段必须是已有字段且不能重复');
  if (
    drop.some((name) => incoming.some((column) => column.dbColumnName === name))
  )
    throw new BadRequestException('不能同时导入和删除同一字段');
  if (drop.length && !dto.autoAdaptSchema)
    throw new BadRequestException('删除字段前请启用字段结构适配');
  if (drop.includes(key) && dto.updateMode === 'APPEND')
    throw new BadRequestException(
      '追加数据时不能删除业务主键；可在覆盖更新时明确删除',
    );
  const changeTypes = config.changeColumnTypes || [];
  if (
    new Set(changeTypes).size !== changeTypes.length ||
    changeTypes.some(
      (name) =>
        !existing.some((column) => column.dbColumnName === name) ||
        !incoming.some((column) => column.dbColumnName === name),
    )
  )
    throw new BadRequestException('类型变更必须对应已映射的现有字段且不能重复');
  if (changeTypes.length && !dto.autoAdaptSchema)
    throw new BadRequestException('类型变更前请启用字段结构适配');
  const added = incoming.filter(
    (column) =>
      !existing.some((field) => field.dbColumnName === column.dbColumnName),
  );
  if (added.length && !dto.autoAdaptSchema)
    throw new BadRequestException('存在新字段，请调整映射或启用字段结构适配');
  const modified: SheetUpdate['modified'] = [];
  const input = incoming.map((column) => {
    const before = existing.find(
      (field) => field.dbColumnName === column.dbColumnName,
    );
    if (!before) return column;
    const after = changeTypes.includes(column.dbColumnName)
      ? {
          ...before,
          dataType: column.dataType,
          maxLength: column.maxLength,
          precision: column.precision,
          scale: column.scale,
        }
      : before;
    if (files.toSqlType(before) !== files.toSqlType(after))
      modified.push({ before, after });
    return { ...after, columnIndex: column.columnIndex };
  });
  const primaryKey = drop.includes(key) ? '' : key;
  if (
    dto.updateMode === 'APPEND' &&
    primaryKey &&
    !input.some((column) => column.dbColumnName === primaryKey)
  )
    throw new BadRequestException('追加时必须映射业务主键字段：' + primaryKey);
  const columns = [
    ...existing
      .filter((column) => !drop.includes(column.dbColumnName))
      .map(
        (column) =>
          modified.find(
            (change) => change.before.dbColumnName === column.dbColumnName,
          )?.after || column,
      ),
    ...added,
  ];
  return { input, added, modified, removed, primaryKey, columns };
}

export async function assertNoConversionWarnings(runner: QueryRunner) {
  const warnings: { Level: string; Code: number; Message: string }[] =
    await runner.query('SHOW WARNINGS');
  const lossy = warnings.find(
    (warning) =>
      warning.Level === 'Warning' ||
      [1264, 1265, 1292, 1366, 1406].includes(Number(warning.Code)),
  );
  if (lossy)
    throw new BadRequestException(
      '字段转换会截断或丢失数据，原来源未更改：' + lossy.Message,
    );
}

export function assertChangedColumnValues(sheet: SheetUpdate, allMapped = false) {
  const columns = allMapped ? sheet.input : sheet.modified.map(({ after }) =>
    sheet.input.find((field) => field.dbColumnName === after.dbColumnName)!);
  for (const column of columns) {
    for (const [index, row] of sheet.rows.entries()) {
      const value: unknown = row[column.columnIndex];
      if (value === null || value === undefined || value === '') continue;
      const type = column.dataType;
      const numeric = Number(value);
      const valid =
        type === 'BIGINT'
          ? /^[+-]?\d+$/.test(String(value).trim())
          : type === 'INT'
            ? Number.isInteger(numeric)
            : type === 'DECIMAL'
              ? Number.isFinite(numeric)
              : type === 'DATE' || type === 'DATETIME'
                ? !Number.isNaN(new Date(String(value)).getTime())
                : true;
      if (!valid)
        throw new BadRequestException(
          `输入第${index + 1}行字段${column.dbColumnName}不能转换为${type}`,
        );
    }
  }
}

export async function applySchema(
  runner: QueryRunner,
  files: FileSourceService,
  stage: string,
  sheet: SheetUpdate,
) {
  const clauses = [
    ...sheet.removed.map(
      (column) => 'DROP COLUMN ' + quote(column.dbColumnName),
    ),
    ...sheet.modified.map(
      ({ after }) =>
        'MODIFY COLUMN ' +
        quote(after.dbColumnName) +
        ' ' +
        files.toSqlType(after) +
        ' NULL',
    ),
    ...sheet.added.map(
      (column) =>
        'ADD COLUMN ' +
        quote(column.dbColumnName) +
        ' ' +
        files.toSqlType(column) +
        ' NULL',
    ),
  ];
  if (!clauses.length) return;
  const changedKey = sheet.modified.find(
    (change) => change.after.dbColumnName === sheet.primaryKey,
  );
  if (changedKey) {
    const indexes: { Key_name: string }[] = await runner.query(
      'SHOW INDEX FROM ' + quote(stage),
    );
    const name = 'idx_' + sheet.primaryKey;
    if (indexes.some((index) => index.Key_name === name))
      clauses.unshift('DROP INDEX ' + quote(name));
    clauses.push(
      'ADD INDEX ' + quote(name) + ' (' + indexColumn(changedKey.after) + ')',
    );
  }
  await runner.query('ALTER TABLE ' + quote(stage) + ' ' + clauses.join(', '));
  await assertNoConversionWarnings(runner);
}
