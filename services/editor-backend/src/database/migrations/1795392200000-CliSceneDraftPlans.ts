import { MigrationInterface, QueryRunner } from 'typeorm';

export class CliSceneDraftPlans1795392200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_draft_plans MODIFY pageUid VARCHAR(36) NULL');
  }

  async down(runner: QueryRunner) {
    const scenePlans = await runner.query(
      "SELECT 1 FROM cli_draft_plans WHERE pageUid IS NULL OR JSON_SEARCH(changes, 'one', 'scene', NULL, '$[*].kind') IS NOT NULL LIMIT 1",
    );
    if (scenePlans.length) throw new Error('CLI 已有三维计划，不能回滚该迁移');
    await runner.query('ALTER TABLE cli_draft_plans MODIFY pageUid VARCHAR(36) NOT NULL');
  }
}
