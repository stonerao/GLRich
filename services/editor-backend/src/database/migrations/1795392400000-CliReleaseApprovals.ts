import { MigrationInterface, QueryRunner, Table, type TableColumnOptions } from 'typeorm';

const id = (name: string, isNullable = false): TableColumnOptions => ({
  name, type: 'varchar', length: '36', isPrimary: name === 'id', isNullable,
});

export class CliReleaseApprovals1795392400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(new Table({
      name: 'cli_release_approvals',
      columns: [
        id('id'), id('keyId'), id('familyId'), id('requesterId'), id('projectId'), id('releaseId'),
        { name: 'effect', type: 'json' },
        { name: 'expiresAt', type: 'datetime', precision: 6 },
        id('operationId', true), id('reviewerId', true),
      ],
      indices: [{ name: 'IDX_cli_release_approvals_expiry', columnNames: ['expiresAt'] }],
    }));
  }

  async down(runner: QueryRunner) {
    const requests = await runner.query('SELECT 1 FROM cli_release_approvals WHERE operationId IS NOT NULL LIMIT 1');
    if (requests.length) throw new Error('CLI 已有发布审批记录，不能回滚该迁移');
    await runner.dropTable('cli_release_approvals');
  }
}
