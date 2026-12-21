import { BadRequestException } from '@nestjs/common';
import type { BIColumn } from '@w3d/contracts/schemas';
import type { AnalysisSource } from './source';
export function analysisIdentifier(type: AnalysisSource['adapter']['type'], name: string) {
  return type === 'mssql' ? `[${name.replace(/]/g, ']]')}]` : ['mysql', 'gbase'].includes(type) ? '`' + name.replace(/`/g, '``') + '`' : '"' + name.replace(/"/g, '""') + '"';
}
function columnType(
  raw: string,
  type: AnalysisSource['adapter']['type'],
): BIColumn['type'] {
  if (/bigint|bigserial/.test(raw)) return 'bigint';
  if (
    /^(?:tinyint|smallint|mediumint|int|serial|decimal|numeric|number|float|double|real|money)/.test(
      raw,
    )
  )
    return 'number';
  if (
    /^bool/.test(raw) ||
    (raw === 'bit' && ['mysql', 'gbase', 'mssql'].includes(type))
  )
    return 'boolean';
  if (
    /timestamp with time zone|datetimeoffset/.test(raw) ||
    (['mysql', 'gbase'].includes(type) && /^timestamp/.test(raw))
  )
    return 'timestamp';
  if (raw === 'date') return type === 'dm' ? 'datetime' : 'date';
  if (
    /^(?:datetime|smalldatetime|timestamp)/.test(raw) &&
    !(type === 'mssql' && raw === 'timestamp')
  )
    return 'datetime';
  if (/char|text|string|clob|enum|uuid|uniqueidentifier/.test(raw))
    return 'string';
  return 'unsupported';
}
export function analysisColumns(source: AnalysisSource): BIColumn[] {
  if (source.columns.length > 512)
    throw new BadRequestException(
      '分析来源超过 512 个字段，请先在数据接入中裁减输出',
    );
  return source.columns.map((column) => ({
    name: column.name,
    label: String(column.comment || column.name).slice(0, 256),
    type: columnType(column.type.toLowerCase(), source.adapter.type),
    nullable: column.nullable,
    primary: column.key === 'PRI' || column.key === 'UNI',
  }));
}
export function numeric(value: unknown, nullable = false): number | null {
  if (nullable && value === null) return null;
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  if (
    !Number.isFinite(parsed) ||
    (Number.isInteger(parsed) && !Number.isSafeInteger(parsed))
  )
    throw new BadRequestException(
      '分析数值超出当前安全显示精度，请在来源中缩放计量单位',
    );
  return parsed;
}
export function wallTime(date: Date, zone: string, onlyDate = false) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}${onlyDate ? '' : ` ${part('hour')}:${part('minute')}:${part('second')}.${String(date.getUTCMilliseconds()).padStart(3, '0')}`}`;
}
export function scalar(
  value: unknown,
  field: BIColumn,
  source: AnalysisSource,
): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (field.type === 'number') return numeric(value)!;
  if (field.type === 'bigint') {
    if (typeof value === 'number' && !Number.isSafeInteger(value))
      throw new BadRequestException('来源大整数标识已失去精度，请使用文本标识');
    return String(value);
  }
  if (field.type === 'boolean') {
    const raw = Buffer.isBuffer(value) && value.length === 1 ? value[0] : value;
    const flag = typeof raw === 'string' ? raw.trim() : raw;
    if (flag === true || flag === 1 || flag === '1') return true;
    if (flag === false || flag === 0 || flag === '0') return false;
    throw new BadRequestException('来源布尔字段不是单值布尔数据');
  }
  if (value instanceof Date)
    return field.type === 'timestamp'
      ? value.toISOString()
      : wallTime(value, source.dateZone, field.type === 'date');
  if (field.type === 'datetime' && typeof value === 'string') {
    const parts = /^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2})(?:\.(\d+))?$/.exec(
      value,
    );
    if (parts)
      return parts[1].replace('T', ' ') + '.' + (parts[2] || '').padEnd(3, '0');
  }
  if (
    field.type === 'timestamp' &&
    typeof value === 'string' &&
    !/(Z|[+-]\d\d:\d\d)$/.test(value)
  )
    return value.replace(' ', 'T') + 'Z';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
