import { DbSource } from '../entities/db-source.entity';
import { DbType } from '../db-types';

export interface TableColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
  key: string;
  defaultValue: any;
  comment: string;
}

export interface DatabaseConnection {
  dbType: DbType;
  query(sql: string, params?: any[]): Promise<Record<string, any>[]>;
  describeQuery?(sql: string, params?: any[]): Promise<TableColumnInfo[]>;
  close(): Promise<void>;
}

export interface DatabaseTableOptions {
  schema?: string;
  qualified?: boolean;
}

export interface DatabaseAdapter {
  readonly type: DbType;
  dispose?(): Promise<void>;
  connect(
    source: Pick<
      DbSource,
      'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'
    >,
    options?: { analysis?: boolean },
  ): Promise<DatabaseConnection>;
  test(
    source: Pick<
      DbSource,
      'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'
    >,
  ): Promise<void>;
  getDatabases?(source: DbSource): Promise<string[]>;
  getSchemas?(source: DbSource): Promise<string[]>;
  getTables(source: DbSource, options?: DatabaseTableOptions): Promise<string[]>;
  getTableColumns(
    source: DbSource,
    tableName: string,
  ): Promise<TableColumnInfo[]>;
  quoteIdentifier(identifier: string): string;
  createPlaceholder(index: number): string;
  applyPagination(sql: string, page: number, pageSize: number): string;
}

export function splitQualifiedName(name: string, defaultSchema?: string) {
  const quoted = /^"((?:[^"]|"")*)"\."((?:[^"]|"")*)"$/.exec(String(name || ''));
  if (quoted)
    return {
      schema: quoted[1].replace(/""/g, '"'),
      table: quoted[2].replace(/""/g, '"'),
    };
  const parts = String(name || '')
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    return {
      schema: parts[0],
      table: parts.slice(1).join('.'),
    };
  }

  return {
    schema: defaultSchema || '',
    table: parts[0] || '',
  };
}

export function normalizeRows(rows: any): Record<string, any>[] {
  if (!rows) return [];
  if (Array.isArray(rows)) return rows as Record<string, any>[];
  return [rows as Record<string, any>];
}

export function normalizePort(port: number | undefined, fallback: number) {
  return Number(port || fallback);
}
