import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimePageControls1795394200000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowPageControls BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowPageControls');
  }
}
