import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimePageVariables1795394100000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowPageVariables BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowPageVariables');
  }
}
