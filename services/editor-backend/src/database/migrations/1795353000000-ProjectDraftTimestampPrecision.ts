import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectDraftTimestampPrecision1795353000000
  implements MigrationInterface
{
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE `projects` MODIFY `draftUpdatedAt` datetime(3) NULL, MODIFY `publishTime` datetime(3) NULL',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE `projects` MODIFY `draftUpdatedAt` datetime NULL, MODIFY `publishTime` datetime NULL',
    );
  }
}
