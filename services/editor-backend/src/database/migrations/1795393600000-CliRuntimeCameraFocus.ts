import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeCameraFocus1795393600000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE cli_runtime_sessions ADD COLUMN allowCameraFocus BOOLEAN NOT NULL DEFAULT FALSE',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE cli_runtime_sessions DROP COLUMN allowCameraFocus',
    );
  }
}
