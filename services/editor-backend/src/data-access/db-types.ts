export const DB_TYPES = [
  'mysql',
  'postgresql',
  'mssql',
  'dm',
  'kingbase',
  'gbase',
  'oscar',
  'xugu',
] as const;

export type DbType = (typeof DB_TYPES)[number];

export interface DbTypeInfo {
  type: DbType;
  label: string;
  defaultPort: number;
}

export const DB_TYPE_INFOS: Record<DbType, DbTypeInfo> = {
  mysql: { type: 'mysql', label: 'MySQL', defaultPort: 3306 },
  postgresql: { type: 'postgresql', label: 'PostgreSQL', defaultPort: 5432 },
  mssql: { type: 'mssql', label: 'SQL Server', defaultPort: 1433 },
  dm: { type: 'dm', label: '达梦数据库', defaultPort: 5236 },
  kingbase: { type: 'kingbase', label: '人大金仓', defaultPort: 54321 },
  gbase: { type: 'gbase', label: '南大通用', defaultPort: 5258 },
  oscar: { type: 'oscar', label: '神通数据库', defaultPort: 2003 },
  xugu: { type: 'xugu', label: '虚谷数据库', defaultPort: 5138 },
};

export function normalizeDbType(type?: string): DbType {
  const normalized = String(type || 'mysql').toLowerCase();
  return DB_TYPES.includes(normalized as DbType)
    ? (normalized as DbType)
    : 'mysql';
}

export function getDefaultDbPort(type?: string): number {
  return DB_TYPE_INFOS[normalizeDbType(type)].defaultPort;
}
