import * as mysql from 'mysql2/promise';
import { createHash } from 'node:crypto';
import { DbType, getDefaultDbPort } from '../db-types';
import { DbSource } from '../entities/db-source.entity';
import {
  DatabaseAdapter,
  DatabaseConnection,
  normalizePort,
  TableColumnInfo,
} from './database-adapter.interface';

class MysqlConnection implements DatabaseConnection {
  constructor(
    public readonly dbType: DbType,
    private readonly connection: mysql.PoolConnection,
    private readonly timeout: number | undefined,
    private readonly onRelease: () => void,
  ) {}

  async query(sql: string, params: any[] = []): Promise<Record<string, any>[]> {
    const [rows] = this.timeout
      ? await this.connection.execute({ sql, timeout: this.timeout }, params)
      : await this.connection.execute(sql, params);
    return Array.isArray(rows) ? (rows as Record<string, any>[]) : [];
  }

  async close(): Promise<void> {
    try {
      // 归还前重置会话，不能把事务、时区或用户变量传给下一位调用者。
      await this.connection.changeUser({});
      this.connection.release();
    } catch (error) {
      this.connection.destroy();
      throw error;
    } finally {
      this.onRelease();
    }
  }
  async describeQuery(
    sql: string,
    params: any[] = [],
  ): Promise<TableColumnInfo[]> {
    const [, fields] = await this.connection.execute(
      { sql, timeout: this.timeout || 30000 },
      params,
    );
    const names: Record<string, string> = {
      TINY: 'tinyint',
      SHORT: 'smallint',
      LONG: 'int',
      INT24: 'int',
      LONGLONG: 'bigint',
      NEWDECIMAL: 'decimal',
      VAR_STRING: 'varchar',
      STRING: 'varchar',
    };
    return fields.map((field) => {
      const native = mysql.Types[field.columnType as keyof typeof mysql.Types];
      const raw = typeof native === 'string' ? native : 'unsupported';
      return {
        name: field.name,
        type:
          raw.includes('BLOB') && field.characterSet !== 63
            ? 'text'
            : names[raw] || raw.toLowerCase(),
        nullable: !((field.flags as number) & 1),
        key: (field.flags as number) & 2 ? 'PRI' : '',
        defaultValue: null,
        comment: '',
      };
    });
  }
}

export class MysqlAdapter implements DatabaseAdapter {
  private readonly pools = new Map<string, { pool: mysql.Pool; active: number }>();

  constructor(public readonly type: DbType = 'mysql') {}

  async dispose(): Promise<void> {
    const pools = [...this.pools.values()];
    this.pools.clear();
    await Promise.all(pools.map(({ pool }) => pool.end()));
  }

  async connect(
    source: Pick<
      DbSource,
      'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'
    >,
    options: { analysis?: boolean } = {},
  ): Promise<DatabaseConnection> {
    const config = {
      host: source.host,
      port: normalizePort(source.port, getDefaultDbPort(this.type)),
      user: source.username,
      password: source.password,
      database: source.database,
      connectTimeout: 10000,
      ...(options.analysis
        ? { dateStrings: true, supportBigNumbers: true, bigNumberStrings: true }
        : {}),
    };
    const key = createHash('sha256').update(JSON.stringify(config)).digest('hex');
    let entry = this.pools.get(key);
    if (!entry) {
      if (this.pools.size >= 16) {
        const idle = [...this.pools].find(([, value]) => value.active === 0);
        if (!idle) throw new Error('数据库连接繁忙，请稍后重试');
        this.pools.delete(idle[0]);
        void idle[1].pool.end().catch(() => undefined);
      }
      entry = { pool: mysql.createPool({
        ...config, connectionLimit: 5, maxIdle: 2, idleTimeout: 60000,
        waitForConnections: true, queueLimit: 50,
      }), active: 0 };
      this.pools.set(key, entry);
    }
    const poolEntry = entry;
    poolEntry.active++;
    let connection: mysql.PoolConnection;
    try {
      connection = await poolEntry.pool.getConnection();
    } catch (error) {
      poolEntry.active--;
      throw error;
    }
    try {
      if (options.analysis) await connection.query("SET time_zone = '+00:00'");
      return new MysqlConnection(
        this.type,
        connection,
        options.analysis ? 30000 : undefined,
        () => { poolEntry.active--; },
      );
    } catch (error) {
      connection.destroy();
      poolEntry.active--;
      throw error;
    }
  }

  async test(
    source: Pick<
      DbSource,
      'host' | 'port' | 'username' | 'password' | 'database' | 'dbType'
    >,
  ): Promise<void> {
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
      const rows = await connection.query('SHOW DATABASES');
      return rows
        .map((row) => String(Object.values(row)[0] || ''))
        .filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getTables(source: DbSource): Promise<string[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query('SHOW TABLES');
      return rows
        .map((row) => String(Object.values(row)[0] || ''))
        .filter(Boolean);
    } finally {
      await connection.close();
    }
  }

  async getTableColumns(
    source: DbSource,
    tableName: string,
  ): Promise<TableColumnInfo[]> {
    const connection = await this.connect(source);
    try {
      const rows = await connection.query(
        `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_KEY, COLUMN_DEFAULT, COLUMN_COMMENT
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
         ORDER BY ORDINAL_POSITION`,
        [tableName],
      );
      return rows.map((row) => ({
        name: row.COLUMN_NAME,
        type: row.DATA_TYPE,
        nullable: row.IS_NULLABLE === 'YES',
        key: row.COLUMN_KEY || '',
        defaultValue: row.COLUMN_DEFAULT,
        comment: row.COLUMN_COMMENT || '',
      }));
    } finally {
      await connection.close();
    }
  }

  quoteIdentifier(identifier: string): string {
    return String(identifier || '')
      .split('.')
      .map((part) => `\`${part.replace(/`/g, '``')}\``)
      .join('.');
  }

  createPlaceholder(): string {
    return '?';
  }

  applyPagination(sql: string, page: number, pageSize: number): string {
    const offset = (page - 1) * pageSize;
    return `${sql} LIMIT ${pageSize} OFFSET ${offset}`;
  }
}
