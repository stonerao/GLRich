import { getDefaultDbPort } from '../db-types';
import { DbSource } from '../entities/db-source.entity';
import {
  DatabaseAdapter,
  DatabaseConnection,
  normalizePort,
  TableColumnInfo,
} from './database-adapter.interface';
import { importOptionalDriver } from './optional-import';

class DmConnection implements DatabaseConnection {
  readonly dbType = 'dm' as const;

  constructor(
    private readonly dmdb: any,
    private readonly connection: any,
  ) {}

  async query(sql: string, params: any[] = []): Promise<Record<string, any>[]> {
    const result = await this.connection.execute(sql, params, {
      outFormat: this.dmdb.OUT_FORMAT_OBJECT,
    });
    return Array.isArray(result?.rows) ? result.rows : [];
  }

  async close(): Promise<void> {
    await this.connection.close();
  }
  async describeQuery(
    sql: string,
    params: any[] = [],
  ): Promise<TableColumnInfo[]> {
    const result = await this.connection.execute(sql, params, {
      outFormat: this.dmdb.OUT_FORMAT_OBJECT,
      extendedMetaData: true,
    });
    return (result.metaData || []).map((field: any) => ({
      name: field.name,
      type: field.dbTypeName || 'unsupported',
      nullable: field.nullable !== false,
      key: '',
      defaultValue: null,
      comment: '',
    }));
  }
}

export class DmAdapter implements DatabaseAdapter {
  readonly type = 'dm' as const;

  async connect(source: Pick<DbSource, 'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'>): Promise<DatabaseConnection> {
    const dmdbModule = await importOptionalDriver(
      'dmdb',
      'pnpm --filter editor-backend add dmdb',
    );
    const dmdb = dmdbModule.default || dmdbModule;
    dmdb.outFormat = dmdb.OUT_FORMAT_OBJECT;
    const connection = await dmdb.getConnection({
      connectString: `${source.host}:${normalizePort(source.port, getDefaultDbPort(this.type))}`,
      user: source.username,
      password: source.password,
      schema: source.database || undefined,
      connectTimeout: 10000,
    });
    return new DmConnection(dmdb, connection);
  }

  async test(source: Pick<DbSource, 'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'>): Promise<void> {
    const connection = await this.connect(source);
    try {
      await connection.query('SELECT 1');
    } finally {
      await connection.close();
    }
  }

  async getTables(source: DbSource): Promise<string[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT TABLE_NAME
         FROM USER_TABLES
         ORDER BY TABLE_NAME`,
      );
      return rows.map(row => String(row.TABLE_NAME || row.table_name || '')).filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getTableColumns(source: DbSource, tableName: string): Promise<TableColumnInfo[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT c.COLUMN_NAME, c.DATA_TYPE, c.NULLABLE, c.DATA_DEFAULT, m.COMMENTS
         FROM USER_TAB_COLUMNS c
         LEFT JOIN USER_COL_COMMENTS m
           ON c.TABLE_NAME = m.TABLE_NAME AND c.COLUMN_NAME = m.COLUMN_NAME
         WHERE c.TABLE_NAME = UPPER(?)
         ORDER BY c.COLUMN_ID`,
        [tableName],
      );
      return rows.map(row => ({
        name: row.COLUMN_NAME || row.column_name,
        type: row.DATA_TYPE || row.data_type,
        nullable: (row.NULLABLE || row.nullable) === 'Y',
        key: '',
        defaultValue: row.DATA_DEFAULT || row.data_default,
        comment: row.COMMENTS || row.comments || '',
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

  createPlaceholder(): string {
    return '?';
  }

  applyPagination(sql: string, page: number, pageSize: number): string {
    const offset = (page - 1) * pageSize;
    return `${sql} OFFSET ${offset} ROWS FETCH NEXT ${pageSize} ROWS ONLY`;
  }
}
