import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeVisibilityRead1795393700000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE cli_runtime_sessions ADD COLUMN allowVisibilityRead BOOLEAN NOT NULL DEFAULT FALSE',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowVisibilityRead');
  }
}
