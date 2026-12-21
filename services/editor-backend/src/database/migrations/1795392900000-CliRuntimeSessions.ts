import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliRuntimeSessions1795392900000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TABLE cli_runtime_sessions (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      projectId VARCHAR(36) NOT NULL,
      userId VARCHAR(36) NOT NULL,
      digest CHAR(64) NOT NULL,
      releaseId VARCHAR(36) NOT NULL,
      pageUid VARCHAR(64) NOT NULL,
      onlineUntil DATETIME(6) NOT NULL,
      consentUntil DATETIME(6) NOT NULL,
      pending JSON NULL,
      INDEX IDX_cli_runtime_sessions_actor (projectId, userId, onlineUntil)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE cli_runtime_sessions');
  }
}
