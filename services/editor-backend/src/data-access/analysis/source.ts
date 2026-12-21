import type {
  DatabaseAdapter,
  DatabaseConnection,
  TableColumnInfo,
} from '../adapters/database-adapter.interface';
import type { DataSource } from 'typeorm';

export interface AnalysisSource {
  sql: string;
  params: any[];
  columns: TableColumnInfo[];
  adapter: DatabaseAdapter;
  query: DatabaseConnection['query'];
  dateZone: string;
}

export async function withFileAnalysisQuery<T>(
  dataSource: DataSource,
  run: (query: DatabaseConnection['query']) => Promise<T>,
): Promise<T> {
  const runner = dataSource.createQueryRunner();
  let previous: string | undefined;
  try {
    const connection = await runner.connect();
    previous = (await runner.query('SELECT @@session.time_zone AS zone'))[0]
      .zone;
    await runner.query("SET time_zone = '+00:00'");
    const query: DatabaseConnection['query'] = (sql, params = []) =>
      new Promise((resolve, reject) => {
        connection.query(
          {
            sql,
            values: params,
            timeout: 30000,
            typeCast: (field: any, next: () => unknown) =>
              ['DATE', 'NEWDATE', 'DATETIME', 'TIMESTAMP', 'LONGLONG'].includes(
                field.type,
              )
                ? field.string()
                : next(),
          },
          (error: Error | null, rows: any) =>
            error ? reject(error) : resolve(rows),
        );
      });
    return await run(query);
  } finally {
    try {
      if (previous !== undefined)
        await runner.query('SET time_zone = ?', [previous]);
    } finally {
      await runner.release();
    }
  }
}
