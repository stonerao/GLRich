import { DbType, getDefaultDbPort } from '../db-types';
import { DbSource } from '../entities/db-source.entity';
import {
  DatabaseAdapter,
  DatabaseConnection,
  normalizePort,
  splitQualifiedName,
  TableColumnInfo,
} from './database-adapter.interface';
import { importOptionalDriver } from './optional-import';

class MssqlConnection implements DatabaseConnection {
  constructor(
    public readonly dbType: DbType,
    private readonly pool: any,
  ) {}

  async query(sql: string, params: any[] = []): Promise<Record<string, any>[]> {
    const request = this.pool.request();
    params.forEach((value, index) => request.input(`p${index + 1}`, value));
    const result = await request.query(sql);
    return Array.isArray(result?.recordset) ? result.recordset : [];
  }

  async close(): Promise<void> {
    await this.pool.close();
  }
  async describeQuery(
    sql: string,
    params: any[] = [],
  ): Promise<TableColumnInfo[]> {
    const request = this.pool.request();
    params.forEach((value, index) => request.input(`p${index + 1}`, value));
    const result = await request.query(sql);
    return Object.values(result.recordset?.columns || {})
      .sort((a: any, b: any) => a.index - b.index)
      .map((field: any) => ({
        name: field.name,
        type: field.type?.declaration || 'unsupported',
        nullable: field.nullable !== false,
        key: '',
        defaultValue: null,
        comment: '',
      }));
  }
}

export class MssqlAdapter implements DatabaseAdapter {
  readonly type: DbType = 'mssql';

  async connect(source: Pick<DbSource, 'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'>): Promise<DatabaseConnection> {
    const mssqlModule = await importOptionalDriver(
      'mssql',
      'pnpm --filter editor-backend add mssql',
    );
    const mssql = mssqlModule.default || mssqlModule;
    const pool = new mssql.ConnectionPool({
      server: source.host,
      port: normalizePort(source.port, getDefaultDbPort(this.type)),
      user: source.username,
      password: source.password,
      database: source.database,
      options: {
        encrypt: false,
        trustServerCertificate: true,
      },
      connectionTimeout: 10000,
      requestTimeout: 30000,
    });
    await pool.connect();
    return new MssqlConnection(this.type, pool);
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
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT name FROM sys.databases
         WHERE state = 0 AND HAS_DBACCESS(name) = 1 ORDER BY name`,
      );
      return rows.map((row) => String(row.name || '')).filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getTables(source: DbSource): Promise<string[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT TABLE_SCHEMA, TABLE_NAME
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_TYPE = 'BASE TABLE'
         ORDER BY TABLE_SCHEMA, TABLE_NAME`,
      );
      return rows.map(row => {
        const schema = row.TABLE_SCHEMA || row.table_schema;
        const table = row.TABLE_NAME || row.table_name;
        return schema && schema !== 'dbo' ? `${schema}.${table}` : table;
      });
    } finally {
      await connection.close();
    }
  }

  async getTableColumns(source: DbSource, tableName: string): Promise<TableColumnInfo[]> {
    const { schema, table } = splitQualifiedName(tableName, 'dbo');
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = @p1 AND TABLE_NAME = @p2
         ORDER BY ORDINAL_POSITION`,
        [schema, table],
      );
      return rows.map(row => ({
        name: row.COLUMN_NAME,
        type: row.DATA_TYPE,
        nullable: row.IS_NULLABLE === 'YES',
        key: '',
        defaultValue: row.COLUMN_DEFAULT,
        comment: '',
      }));
    } finally {
      await connection.close();
    }
  }

  quoteIdentifier(identifier: string): string {
    return String(identifier || '')
      .split('.')
      .map(part => `[${part.replace(/]/g, ']]')}]`)
      .join('.');
  }

  createPlaceholder(index: number): string {
    return `@p${index}`;
  }

  applyPagination(sql: string, page: number, pageSize: number): string {
    const offset = (page - 1) * pageSize;
    return `${sql} ORDER BY (SELECT NULL) OFFSET ${offset} ROWS FETCH NEXT ${pageSize} ROWS ONLY`;
  }
}
