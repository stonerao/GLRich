import { BadRequestException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import type { NormalizedColumn } from '../file-source.service';

export const quote = (value: string) =>
  '`' + String(value).replace(/`/g, '``') + '`';
export function indexColumn(column: NormalizedColumn) {
  const prefix =
    column.dataType === 'TEXT'
      ? 191
      : column.dataType === 'VARCHAR'
        ? Math.min(column.maxLength || 255, 191)
        : 0;
  return quote(column.dbColumnName) + (prefix ? `(${prefix})` : '');
}
export function managedTable(sourceId: string, table: string) {
  const prefix = 'da_file_' + sourceId.replace(/-/g, '').slice(0, 16) + '_';
  if (!table.startsWith(prefix) || !/^[a-zA-Z0-9_]+$/.test(table))
    throw new BadRequestException('文件数据表不属于此来源的托管命名空间');
  return quote(table);
}
export async function exists(runner: QueryRunner, table: string) {
  const rows = await runner.query(
    'SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
    [table],
  );
  return Number(rows[0].count) > 0;
}
export async function drop(
  runner: QueryRunner,
  sourceId: string,
  names: string[],
) {
  if (names.length)
    await runner.query(
      'DROP TABLE IF EXISTS ' +
        [...new Set(names)]
          .map((name) => managedTable(sourceId, name))
          .join(', '),
    );
}
export async function insertFrom(
  runner: QueryRunner,
  destination: string,
  incoming: string,
  original: string,
  columns: NormalizedColumn[],
  offset: number,
  primaryKey?: string,
) {
  const business = columns.map((column) => column.dbColumnName),
    names = ['_row_index', ...business, '_import_version', 'created_at'];
  const selected = [
    'incoming._row_index + ?',
    ...business.map((name) => 'incoming.' + quote(name)),
    'incoming._import_version',
    'incoming.created_at',
  ].join(', ');
  const key = primaryKey ? quote(primaryKey) : '',
    textKey = ['VARCHAR', 'TEXT'].includes(
      columns.find((column) => column.dbColumnName === primaryKey)?.dataType ||
        '',
    ),
    missing = key
      ? `(incoming.${key} IS NULL${textKey ? ` OR incoming.${key} = ''` : ''})`
      : '';
  const from = key
    ? `(SELECT data.*, ROW_NUMBER() OVER (PARTITION BY ${key} ORDER BY _row_index, _id) AS _file_duplicate_rank FROM ${quote(incoming)} data) incoming`
    : quote(incoming) + ' incoming';
  const joined = key
    ? ` LEFT JOIN ${quote(original)} previous ON NOT ${missing} AND previous.${key} = incoming.${key}`
    : '';
  const where = key
    ? ` WHERE (${missing} OR incoming._file_duplicate_rank = 1) AND previous._id IS NULL`
    : '';
  const result = await runner.query(
    `INSERT INTO ${quote(destination)} (${names.map(quote).join(', ')}) SELECT ${selected} FROM ${from}${joined}${where} ORDER BY incoming._row_index`,
    [offset],
  );
  return Number(result.affectedRows);
}
