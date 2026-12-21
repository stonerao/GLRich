import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliLibraryApprovalScope1795392800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_release_approvals MODIFY projectId VARCHAR(36) NULL');
  }

  async down(runner: QueryRunner) {
    const existing = await runner.query('SELECT id FROM cli_release_approvals WHERE projectId IS NULL LIMIT 1');
    if (existing.length) throw new Error('Cannot drop support for existing component library approval records');
    await runner.query('ALTER TABLE cli_release_approvals MODIFY projectId VARCHAR(36) NOT NULL');
  }
}
