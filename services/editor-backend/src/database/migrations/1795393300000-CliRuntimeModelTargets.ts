import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeModelTargets1795393300000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowModelTargets BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowModelTargets');
  }
}
