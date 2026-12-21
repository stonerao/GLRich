import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeCameraRead1795393800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowCameraRead BOOLEAN NOT NULL DEFAULT FALSE');
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowCameraRead');
  }
}
