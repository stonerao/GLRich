import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CliProjectEvents1795393000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    const [projectId] = await runner.query(
      "SELECT CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation FROM information_schema.COLUMNS " +
      "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'id'",
    ) as Array<{ charset: string; collation: string }>;
    if (!projectId || !/^[a-z0-9_]+$/i.test(projectId.charset) || !/^[a-z0-9_]+$/i.test(projectId.collation)) {
      throw new Error('无法确定 projects.id 的字符集和排序规则');
    }
    await runner.query(`CREATE TABLE cli_project_events (
      sequence BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      eventCursor VARCHAR(36) NOT NULL,
      projectId VARCHAR(36) CHARACTER SET ${projectId.charset} COLLATE ${projectId.collation} NOT NULL,
      operationId VARCHAR(36) NOT NULL,
      eventType VARCHAR(24) NOT NULL,
      action VARCHAR(40) NOT NULL,
      draftRevision INT UNSIGNED NOT NULL,
      releaseId VARCHAR(36) NULL,
      pageUid VARCHAR(64) NULL,
      createdAt DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
      UNIQUE INDEX UQ_cli_project_event_cursor (eventCursor),
      INDEX IDX_cli_project_event_project (projectId, sequence),
      CONSTRAINT FK_cli_project_event_project FOREIGN KEY (projectId) REFERENCES projects (id) ON DELETE CASCADE
    ) ENGINE=InnoDB`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE cli_project_events');
  }
}
