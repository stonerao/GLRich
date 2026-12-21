import { MigrationInterface, QueryRunner } from 'typeorm';

export class CliLifecycleOperations1795392100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE cli_operations MODIFY planId VARCHAR(36) NULL, ADD requestHash CHAR(64) NULL',
    );
  }

  async down(runner: QueryRunner) {
    const lifecycleReceipts = await runner.query('SELECT 1 FROM cli_operations WHERE planId IS NULL LIMIT 1');
    if (lifecycleReceipts.length) {
      throw new Error('CLI 工程操作已有历史回执，不能回滚该迁移');
    }
    await runner.query(
      'ALTER TABLE cli_operations MODIFY planId VARCHAR(36) NOT NULL, DROP requestHash',
    );
  }
}
