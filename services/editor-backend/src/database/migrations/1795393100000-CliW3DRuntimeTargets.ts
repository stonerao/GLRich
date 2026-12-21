import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliW3DRuntimeTargets1795393100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions MODIFY pageUid VARCHAR(64) NULL, ADD COLUMN sceneId VARCHAR(128) NULL');
  }

  async down(runner: QueryRunner) {
    await runner.query('DELETE FROM cli_runtime_sessions WHERE sceneId IS NOT NULL');
    await runner.query('ALTER TABLE cli_runtime_sessions MODIFY pageUid VARCHAR(64) NOT NULL, DROP COLUMN sceneId');
  }
}
