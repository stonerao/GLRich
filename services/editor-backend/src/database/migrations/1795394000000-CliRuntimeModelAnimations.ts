import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeModelAnimations1795394000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowModelAnimations BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowModelAnimations');
  }
}
