import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeCameraTours1795393900000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowCameraTours BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowCameraTours');
  }
}
