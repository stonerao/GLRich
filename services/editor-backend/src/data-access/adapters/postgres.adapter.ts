import { DbType, getDefaultDbPort } from '../db-types';
import { DbSource } from '../entities/db-source.entity';
import {
  DatabaseAdapter,
  DatabaseConnection,
  DatabaseTableOptions,
  normalizePort,
  splitQualifiedName,
  TableColumnInfo,
} from './database-adapter.interface';
import { importOptionalDriver } from './optional-import';

class PostgresConnection implements DatabaseConnection {
  constructor(
    public readonly dbType: DbType,
    private readonly client: any,
  ) {}

  async query(sql: string, params: any[] = []): Promise<Record<string, any>[]> {
    const result = await this.client.query(sql, params);
    return Array.isArray(result?.rows) ? result.rows : [];
  }

  async close(): Promise<void> {
    await this.client.end();
  }
  async describeQuery(
    sql: string,
    params: any[] = [],
  ): Promise<TableColumnInfo[]> {
    const result = await this.client.query(sql, params);
    const ids = [
      ...new Set(result.fields.map((field: any) => field.dataTypeID)),
    ];
    const types = await this.client.query(
      'SELECT t.oid, COALESCE(b.typname, t.typname) AS name, COALESCE(b.typtype, t.typtype) AS kind FROM pg_catalog.pg_type t LEFT JOIN pg_catalog.pg_type b ON b.oid = t.typbasetype WHERE t.oid = ANY($1::oid[])',
      [ids],
    );
    const map = new Map(types.rows.map((row: any) => [Number(row.oid), row]));
    const names: Record<string, string> = {
      int2: 'smallint',
      int4: 'integer',
      int8: 'bigint',
      float4: 'real',
      float8: 'double precision',
      bpchar: 'char',
      name: 'varchar',
      timestamptz: 'timestamp with time zone',
    };
    return result.fields.map((field: any) => {
      const type = map.get(field.dataTypeID) as
        { name: string; kind: string } | undefined;
      return {
        name: field.name,
        type:
          type?.kind === 'e'
            ? 'varchar'
            : names[type?.name || ''] || type?.name || 'unsupported',
        nullable: true,
        key: '',
        defaultValue: null,
        comment: '',
      };
    });
  }
}

export class PostgresAdapter implements DatabaseAdapter {
  constructor(public readonly type: DbType = 'postgresql') {}

  async connect(source: Pick<DbSource, 'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'>, options: { analysis?: boolean } = {}): Promise<DatabaseConnection> {
    const pg = await importOptionalDriver(
      'pg',
      'pnpm --filter editor-backend add pg',
    );
    const Client = pg.Client || pg.default?.Client;
    if (!Client) {
      throw new Error('数据库驱动 pg 加载失败：未找到 Client');
    }

    const client = new Client({
      host: source.host,
      port: normalizePort(source.port, getDefaultDbPort(this.type)),
      user: source.username,
      password: source.password,
      database: source.database,
      connectionTimeoutMillis: 10000,
      ...(options.analysis ? { statement_timeout: 30000, query_timeout: 30000 } : {}),
    });
    await client.connect();
    return new PostgresConnection(this.type, client);
  }

  async test(source: Pick<DbSource, 'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'>): Promise<void> {
    const connection = await this.connect(source);
    try {
      await connection.query('SELECT 1');
    } finally {
      await connection.close();
    }
  }

  async getDatabases(source: DbSource): Promise<string[]> {
    const connection = await this.connect(source, { analysis: true });
    try {
      const rows = await connection.query(
        `SELECT datname AS name FROM pg_database
         WHERE datallowconn AND NOT datistemplate
           AND has_database_privilege(datname, 'CONNECT')
         ORDER BY datname`,
      );
      return rows.map((row) => String(row.name || '')).filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getSchemas(source: DbSource): Promise<string[]> {
    const connection = await this.connect(source, { analysis: true });
    try {
      const rows = await connection.query(
        `SELECT schema_name AS name FROM information_schema.schemata
         WHERE schema_name NOT IN ('pg_catalog', 'information_schema')
           AND schema_name NOT LIKE 'pg_toast%' AND schema_name NOT LIKE 'pg_temp_%'
         ORDER BY schema_name`,
      );
      return rows.map((row) => String(row.name || '')).filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getTables(source: DbSource, options: DatabaseTableOptions = {}): Promise<string[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT table_schema, table_name
         FROM information_schema.tables
         WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
           AND table_type = 'BASE TABLE'${options.schema ? '\n           AND table_schema = $1' : ''}
         ORDER BY table_schema, table_name`,
        options.schema ? [options.schema] : [],
      );
      return rows.map(row => {
        const schema = row.table_schema;
        const table = row.table_name;
        if (!schema || (!options.qualified && schema === 'public')) return table;
        if (options.qualified && schema.includes('.'))
          return `"${schema.replace(/"/g, '""')}"."${table.replace(/"/g, '""')}"`;
        return `${schema}.${table}`;
      });
    } finally {
      await connection.close();
    }
  }

  async getTableColumns(source: DbSource, tableName: string): Promise<TableColumnInfo[]> {
    const { schema, table } = splitQualifiedName(tableName, 'public');
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = $2
         ORDER BY ordinal_position`,
        [schema, table],
      );
      return rows.map(row => ({
        name: row.column_name,
        type: row.data_type,
        nullable: row.is_nullable === 'YES',
        key: '',
        defaultValue: row.column_default,
        comment: '',
      }));
    } finally {
      await connection.close();
    }
  }

  quoteIdentifier(identifier: string): string {
    return String(identifier || '')
      .split('.')
      .map(part => `"${part.replace(/"/g, '""')}"`)
      .join('.');
  }

  createPlaceholder(index: number): string {
    return `$${index}`;
  }

  applyPagination(sql: string, page: number, pageSize: number): string {
    const offset = (page - 1) * pageSize;
    return `${sql} LIMIT ${pageSize} OFFSET ${offset}`;
  }
}
