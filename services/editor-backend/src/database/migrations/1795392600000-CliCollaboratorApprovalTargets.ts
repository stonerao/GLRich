import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliCollaboratorApprovalTargets1795392600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE cli_release_approvals MODIFY releaseId VARCHAR(36) NULL');
  }

  async down(queryRunner: QueryRunner) {
    const existing = await queryRunner.query('SELECT id FROM cli_release_approvals WHERE releaseId IS NULL LIMIT 1');
    if (existing.length) throw new Error('保留协作者审批记录时无法回退此迁移');
    await queryRunner.query('ALTER TABLE cli_release_approvals MODIFY releaseId VARCHAR(36) NOT NULL');
  }
}
