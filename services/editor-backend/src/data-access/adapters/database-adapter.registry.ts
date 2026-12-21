import { DbType, normalizeDbType } from '../db-types';
import { DatabaseAdapter } from './database-adapter.interface';
import { DmAdapter } from './dm.adapter';
import { MssqlAdapter } from './mssql.adapter';
import { MysqlAdapter } from './mysql.adapter';
import { PostgresAdapter } from './postgres.adapter';

const adapters: Record<DbType, DatabaseAdapter> = {
  mysql: new MysqlAdapter('mysql'),
  postgresql: new PostgresAdapter('postgresql'),
  mssql: new MssqlAdapter(),
  dm: new DmAdapter(),
  kingbase: new PostgresAdapter('kingbase'),
  gbase: new MysqlAdapter('gbase'),
  oscar: new PostgresAdapter('oscar'),
  xugu: new PostgresAdapter('xugu'),
};

export function getDatabaseAdapter(type?: string): DatabaseAdapter {
  return adapters[normalizeDbType(type)];
}

export async function disposeDatabaseAdapters(): Promise<void> {
  await Promise.all(Object.values(adapters).map((adapter) => adapter.dispose?.()));
}
