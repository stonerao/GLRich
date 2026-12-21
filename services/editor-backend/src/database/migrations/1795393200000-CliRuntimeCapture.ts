import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeCapture1795393200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE cli_runtime_sessions ADD COLUMN allowCapture BOOLEAN NOT NULL DEFAULT FALSE');
    await runner.query("ALTER TABLE cli_exports ADD COLUMN purpose VARCHAR(16) NOT NULL DEFAULT 'export'");
  }

  async down(runner: QueryRunner) {
    const captures = await runner.query("SELECT id FROM cli_exports WHERE purpose = 'runtime-capture' LIMIT 1") as unknown[];
    if (captures.length) throw new Error('无法降级含预览截图记录的产物目录');
    await runner.query('ALTER TABLE cli_exports DROP COLUMN purpose');
    await runner.query('ALTER TABLE cli_runtime_sessions DROP COLUMN allowCapture');
  }
}
