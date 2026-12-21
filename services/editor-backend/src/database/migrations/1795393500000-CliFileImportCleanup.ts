import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliFileImportCleanup1795393500000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE cli_operations
      ADD COLUMN fileImportDeadline DATETIME(6) NULL,
      ADD COLUMN fileImportCleanupAt DATETIME(6) GENERATED ALWAYS AS (
        CASE WHEN JSON_UNQUOTE(JSON_EXTRACT(receipt, '$.action')) = 'data-source.import-file'
          AND JSON_UNQUOTE(JSON_EXTRACT(receipt, '$.status')) = 'running'
          THEN COALESCE(fileImportDeadline, TIMESTAMPADD(HOUR, 24, createdAt)) ELSE NULL END
      ) VIRTUAL,
      ADD INDEX IDX_cli_operations_file_import_cleanup (fileImportCleanupAt)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE cli_operations
      DROP INDEX IDX_cli_operations_file_import_cleanup, DROP COLUMN fileImportCleanupAt, DROP COLUMN fileImportDeadline`);
  }
}
