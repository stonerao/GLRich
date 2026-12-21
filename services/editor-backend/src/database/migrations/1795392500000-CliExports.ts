import { MigrationInterface, QueryRunner, Table, type TableColumnOptions } from 'typeorm';

const id = (name: string, isNullable = false): TableColumnOptions => ({
  name, type: 'varchar', length: '36', isPrimary: name === 'id', isNullable,
});
const time = (name: string, isNullable = false): TableColumnOptions => ({ name, type: 'datetime', precision: 6, isNullable });

export class CliExports1795392500000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(new Table({
      name: 'cli_exports',
      columns: [
        id('id'), id('familyId'), id('keyId'), id('operationId'), id('projectId'),
        { name: 'status', type: 'varchar', length: '12' }, { name: 'snapshot', type: 'json', isNullable: true },
        id('leaseToken', true), time('leaseUntil', true), time('expiresAt', true),
        { name: 'attempts', type: 'tinyint', unsigned: true, default: 0 },
        { ...time('createdAt'), default: 'CURRENT_TIMESTAMP(6)' },
      ],
      indices: [
        { name: 'IDX_cli_exports_queue', columnNames: ['status', 'leaseUntil', 'createdAt'] },
        { name: 'IDX_cli_exports_family', columnNames: ['familyId', 'status'] },
        { name: 'IDX_cli_exports_expiry', columnNames: ['expiresAt'] },
      ],
    }));
  }

  async down(runner: QueryRunner) {
    const jobs = await runner.query('SELECT 1 FROM cli_exports LIMIT 1');
    if (jobs.length) throw new Error('CLI 已有导出作业，不能回滚该迁移');
    await runner.dropTable('cli_exports');
  }
}
